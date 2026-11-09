// The assistant: one sentence in, one answer out.
//   1. Plain commands ("go to my cart", "add the second one") are answered by the rules at once.
//   2. Anything else goes to Claude when ANTHROPIC_API_KEY is set,
//   3. or to the built-in matcher when it isn't (or Claude is unavailable).
// Either way the answer is checked against the lessons just read from MongoDB.
//
// Answer shape: { reply, action, results: [{ lesson, reason }], plan, source }
//   action: null | { type: 'navigate', target } | { type: 'open', lessonId } | { type: 'add', lessonIds }
//           | { type: 'add_plan' } | { type: 'sort', by, order } | { type: 'theme', theme }
//           | { type: 'scroll', direction } | { type: 'cart_summary' } | { type: 'sign_out' } | { type: 'close' }
import { collection } from '../db.js';
import { askClaude, claudeEnabled } from './claude.js';
import { candidatesFor, fullFor, recommend } from './matching.js';
import { personalPicks } from './personal.js';
import { streakForUser, streakSentence } from '../streaks.js';
import { buildPlan, planReply } from './planner.js';
import { NAV_TARGETS, describe, readCommand, readCriteria } from './rules.js';

// Every lesson, with its guide's name, straight from the database.
export async function loadCatalogue() {
  const [lessons, teachers] = await Promise.all([
    collection('lessons').find().sort({ title: 1 }).toArray(),
    collection('teachers').find().toArray(),
  ]);
  const names = new Map(teachers.map((teacher) => [teacher._id.toString(), `${teacher.firstName} ${teacher.lastName}`]));
  return {
    lessons: lessons.map((lesson) => ({ ...lesson, teacherName: names.get(lesson.teacherId?.toString()) || '' })),
    teachers,
  };
}

export async function answer({ message, lastLessonIds, hasPlan, history }, user = null) {
  const { lessons, teachers } = await loadCatalogue();

  // "What's my streak?"
  if (/\bstreaks?\b/i.test(message)) {
    if (!user) return finish({ reply: 'Sign in to see your weekly streak.', action: { type: 'navigate', target: 'signin' }, results: [], plan: null, source: 'rules' });
    const streak = await streakForUser(user._id);
    return finish({ reply: streakSentence(streak), action: { type: 'navigate', target: 'bookings' }, results: [], plan: null, source: 'rules' });
  }

  const command = readCommand(message, { lessons, lastLessonIds, hasPlan });
  if (command) return finish({ results: [], plan: null, ...command, source: 'rules' });

  // "What do you recommend for my kids?" with no interests named: use the onboarding profile.
  const forMe = /\b(recommend|suggest|what should|ideas|picked for|based on|for (my|our) (kids|children|son|daughter|family)|for (me|us))\b/i.test(message);
  if (forMe && !readCriteria(message, teachers).interests.length) {
    if (user?.profile) return finish(fromProfile(user.profile, lessons));
    if (!claudeEnabled()) {
      const reply = user
        ? 'Tell me what your child enjoys, like Lego, drawing or football, or set up your family\'s interests and I\'ll suggest classes for each child.'
        : 'Tell me what your child enjoys, like Lego, drawing or football. Or sign in and tell us about your family, and I\'ll suggest classes for each child.';
      return finish({ reply, action: user ? { type: 'navigate', target: 'interests' } : null, results: [], plan: null, source: 'rules' });
    }
  }

  if (claudeEnabled()) {
    try {
      return finish(await fromClaude(message, lessons, teachers, { lastLessonIds, history }));
    } catch (error) {
      console.error('Assistant: Claude unavailable, using the built-in rules.', error.message);
    }
  }
  return finish(fromRules(message, lessons, teachers));
}

// ---------- Built-in rules ----------

function fromRules(message, lessons, teachers) {
  const criteria = readCriteria(message, teachers);

  if (criteria.isPlan && criteria.children.length) {
    const children = criteria.children.map((child) => ({
      ...child,
      candidates: candidatesFor(child, lessons, criteria),
      full: fullFor(child, lessons),
    }));
    const plan = buildPlan(children, criteria);
    if (plan) return { reply: planReply(plan), action: null, results: [], plan, source: 'rules' };
  }

  return { ...recommend(criteria, lessons), action: null, plan: null, source: 'rules' };
}

// ---------- From the onboarding profile ----------

function fromProfile(profile, lessons) {
  const { children, plan } = personalPicks(profile, lessons);
  const results = children.flatMap((child) => child.picks.slice(0, 2).map((pick) => ({ ...pick, reason: `For ${child.name}: ${pick.reason}` })));
  if (plan) return { reply: `Based on what you told us. ${planReply(plan)}`, action: null, results, plan, source: 'rules' };

  const lines = children.map((child) => (child.picks[0] ? `${child.name}: ${child.picks[0].lesson.title}` : `${child.name}: ${child.notes.join(' ')}`));
  return { reply: `Based on what you told us. ${lines.join('. ')}.`, action: null, results, plan: null, source: 'rules' };
}

// ---------- Claude, checked ----------

async function fromClaude(message, lessons, teachers, { lastLessonIds, history }) {
  const byId = new Map(lessons.map((lesson) => [lesson._id.toString(), lesson]));
  const shown = lastLessonIds.map((id) => byId.get(id)?.title).filter(Boolean);
  const prompt = shown.length ? `${message}\n\n(Classes on the parent's screen now, in order: ${shown.join('; ')})` : message;

  const said = await askClaude(prompt, lessons, history);
  const reply = said.reply.slice(0, 600);

  if (said.intent === 'navigate' && NAV_TARGETS.includes(said.navigateTo)) {
    return { reply, action: { type: 'navigate', target: said.navigateTo }, results: [], plan: null, source: 'claude' };
  }

  if (said.intent === 'plan' && Array.isArray(said.plan?.children) && said.plan.children.length) {
    const criteria = readCriteria(message, teachers);
    const children = said.plan.children.slice(0, 4).map((child) => {
      const named = (child.lessonIds || []).map((id) => byId.get(id)).filter(Boolean); // only real lessons
      return {
        name: typeof child.name === 'string' ? child.name.slice(0, 30) : null,
        interest: String(child.interest || 'their interests').slice(0, 60),
        // Claude's order is kept as the child's preference.
        candidates: named.filter((lesson) => lesson.space > 0).slice(0, 4),
        full: named.filter((lesson) => lesson.space === 0).map((lesson) => lesson.title),
      };
    });
    const budget = Number.isFinite(said.plan.budget) && said.plan.budget > 0 ? said.plan.budget : criteria.budget;
    const plan = buildPlan(children, { budget, oneStop: Boolean(said.plan.oneStop) || criteria.oneStop });
    // The spoken total comes from the plan the code built, not from Claude.
    if (plan) return { reply: planReply(plan), action: null, results: [], plan, source: 'claude' };
  }

  const results = (said.picks || [])
    .map((pick) => ({ lesson: byId.get(pick.lessonId), reason: String(pick.reason || '').slice(0, 200) }))
    .filter((pick) => pick.lesson && pick.lesson.space > 0)
    .slice(0, 4)
    .map((pick) => ({ lesson: pick.lesson, reason: `${pick.reason} ${describe(pick.lesson)}`.trim() }));

  // Claude meant to recommend but every id was unusable: fall back rather than show nothing.
  if (said.intent === 'recommend' && !results.length) return fromRules(message, lessons, teachers);

  return { reply, action: null, results, plan: null, source: 'claude' };
}

// The client only needs plain JSON: ids as strings, and no internal fields.
function finish(answer) {
  const clean = (lesson) => ({ ...lesson, _id: lesson._id.toString(), teacherId: lesson.teacherId?.toString() });
  return {
    reply: answer.reply,
    action: answer.action || null,
    results: (answer.results || []).map((result) => ({ lesson: clean(result.lesson), reason: result.reason })),
    plan: answer.plan
      ? { ...answer.plan, children: answer.plan.children.map((child) => ({ ...child, lesson: clean(child.lesson) })) }
      : null,
    source: answer.source,
  };
}
