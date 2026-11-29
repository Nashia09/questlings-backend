import { collection } from '../db.js';
import { askClaude, claudeEnabled } from './claude.js';
import { candidatesFor, fullFor, recommend } from './matching.js';
import { personalPicks } from './personal.js';
import { streakForUser, streakSentence } from '../streaks.js';
import { buildPlan, planReply } from './planner.js';
import { NAV_TARGETS, describe, readCommand, readCriteria } from './rules.js';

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

  if (/\bstreaks?\b/i.test(message)) {
    if (!user) return finish({ reply: 'Sign in to see your weekly streak.', action: { type: 'navigate', target: 'signin' }, results: [], plan: null, source: 'rules' });
    const streak = await streakForUser(user._id);
    return finish({ reply: streakSentence(streak), action: { type: 'navigate', target: 'bookings' }, results: [], plan: null, source: 'rules' });
  }

  const command = readCommand(message, { lessons, lastLessonIds, hasPlan });
  if (command) return finish({ results: [], plan: null, ...command, source: 'rules' });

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

function fromProfile(profile, lessons) {
  const { children, plan } = personalPicks(profile, lessons);
  const results = children.flatMap((child) => child.picks.slice(0, 2).map((pick) => ({ ...pick, reason: `For ${child.name}: ${pick.reason}` })));
  if (plan) return { reply: `Based on what you told us. ${planReply(plan)}`, action: null, results, plan, source: 'rules' };

  const lines = children.map((child) => (child.picks[0] ? `${child.name}: ${child.picks[0].lesson.title}` : `${child.name}: ${child.notes.join(' ')}`));
  return { reply: `Based on what you told us. ${lines.join('. ')}.`, action: null, results, plan: null, source: 'rules' };
}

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
      const named = (child.lessonIds || []).map((id) => byId.get(id)).filter(Boolean);
      return {
        name: typeof child.name === 'string' ? child.name.slice(0, 30) : null,
        interest: String(child.interest || 'their interests').slice(0, 60),
        candidates: named.filter((lesson) => lesson.space > 0).slice(0, 4),
        full: named.filter((lesson) => lesson.space === 0).map((lesson) => lesson.title),
      };
    });
    const budget = Number.isFinite(said.plan.budget) && said.plan.budget > 0 ? said.plan.budget : criteria.budget;
    const plan = buildPlan(children, { budget, oneStop: Boolean(said.plan.oneStop) || criteria.oneStop });
    if (plan) return { reply: planReply(plan), action: null, results: [], plan, source: 'claude' };
  }

  const results = (said.picks || [])
    .map((pick) => ({ lesson: byId.get(pick.lessonId), reason: String(pick.reason || '').slice(0, 200) }))
    .filter((pick) => pick.lesson && pick.lesson.space > 0)
    .slice(0, 4)
    .map((pick) => ({ lesson: pick.lesson, reason: `${pick.reason} ${describe(pick.lesson)}`.trim() }));

  if (said.intent === 'recommend' && !results.length) return fromRules(message, lessons, teachers);

  return { reply, action: null, results, plan: null, source: 'claude' };
}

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
