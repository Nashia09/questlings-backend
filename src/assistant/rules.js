// The assistant's built-in rules: no AI, just patterns. They answer every plain command
// ("take me to my cart", "add the second one", "dark mode") straight away, and they read a
// request ("something sporty in Hendon under £30") into criteria the code can check
// against the real lessons. Claude (claude.js) is only asked when a key is set and the
// message isn't a plain command.
import { findInterests } from './interests.js';

export const STOPS = ['Golders Green', 'Brent Cross', 'Hendon', 'Colindale']; // in order along the line
export const NAV_TARGETS = ['home', 'cart', 'bookings', 'interests', 'signin', 'stops', 'worlds', 'classes', 'how', 'why', 'guides', 'book'];
export const WORLD_NAMES = {
  inventor: 'Inventor Island',
  creator: 'Creator Cove',
  rhythm: 'Rhythm Reef',
  champion: 'Champion Peaks',
  discovery: 'Discovery Woods',
};

const HELP_REPLY =
  'Try: "something for a child who loves Lego", "football in Brent Cross under £25", ' +
  '"plan for two kids, one likes drums and one likes chess, under £60", "add the first one", ' +
  '"take me to my cart" or "switch to light mode".';

const ORDINALS = { first: 0, '1st': 0, one: 0, second: 1, '2nd': 1, two: 1, third: 2, '3rd': 2, three: 2, fourth: 3, '4th': 3, four: 3 };

const lower = (text) => text.toLowerCase().replace(/[’‘]/g, "'");

// ---------- Reading details out of a sentence ----------

// "under £30", "less than 25 pounds", "budget of £70", "£60"
function readAmount(text) {
  const match =
    text.match(/(?:under|below|less than|no more than|max(?:imum)?|up to|budget(?: of| is)?|within|spend(?:ing)?)\s*£?\s*(\d+(?:\.\d{1,2})?)/) ||
    text.match(/£\s*(\d+(?:\.\d{1,2})?)/) ||
    text.match(/(\d+(?:\.\d{1,2})?)\s*(?:pounds|quid)\b/);
  return match ? Number(match[1]) : null;
}

// "two kids", "my 3 children", "twins", "both"
function readChildCount(text) {
  const words = { two: 2, three: 3, four: 4, both: 2, twins: 2, 2: 2, 3: 3, 4: 4 };
  const match = text.match(/\b(two|three|four|2|3|4)\s+(?:kids|children|boys|girls|sons|daughters|little ones)\b/) || text.match(/\b(both|twins)\b/);
  return match ? words[match[1]] : null;
}

// A name just before "likes/loves/…", e.g. "Ada loves robots". Uses the original capitals.
const NOT_NAMES = new Set(['One', 'The', 'My', 'Our', 'She', 'He', 'They', 'And', 'But', 'Other', 'Another', 'Son', 'Daughter', 'Who', 'That', 'I']);
function readName(clause) {
  const match = clause.match(/\b([A-Z][a-z]{1,15}),?\s+(?:who\s+|who's\s+)?(?:likes|loves|enjoys|adores|is into|is mad about|is obsessed with|wants|prefers|is)\b/);
  return match && !NOT_NAMES.has(match[1]) ? match[1] : null;
}

// Everything the rules can tell from a recommendation or planning request.
export function readCriteria(message, teachers) {
  const text = lower(message);
  const interests = findInterests(text);
  const amount = readAmount(text);
  const childCount = readChildCount(text);

  const isPlan =
    /\bplan\b|\b(kids|children|siblings|twins)\b|\bthe other\b|\bboth\b|\bmy (son|daughter) and\b/.test(text) || childCount !== null;

  return {
    text,
    interests,
    isPlan,
    childCount,
    budget: isPlan ? amount : null,
    maxPrice: isPlan ? null : amount,
    cheapest: /\b(cheapest|cheap|lowest price|least expensive|affordable|budget)\b/.test(text),
    stops: STOPS.filter((stop) => text.includes(stop.toLowerCase())),
    oneStop: /\b(one stop|same stop|one place|same place|one trip|single trip|together)\b/.test(text),
    worlds: Object.entries(WORLD_NAMES)
      .filter(([key, name]) => text.includes(name.toLowerCase()) || new RegExp(`\\b${key}s?\\b`).test(text))
      .map(([key]) => key),
    teacherIds: teachers
      .filter((teacher) => new RegExp(`\\b${teacher.firstName.toLowerCase()}\\b`).test(text))
      .map((teacher) => teacher._id.toString()),
    // Children for a plan: each clause with an interest is one child ("one likes drums, the other likes chess").
    children: isPlan ? readChildren(message, childCount) : [],
  };
}

// Children for a plan. A clause with its own "likes/loves/is into…" starts a new child
// ("Ada loves robots, Sam loves drums"); a bare clause adds to the one before ("robots and lego").
const CHILD_VERB = /\b(likes?|loves?|enjoys?|adores?|into|wants?|prefers?|obsessed|mad about|keen on|fan of)\b/i;

function readChildren(message, childCount) {
  const clauses = message.split(/,|;|\band\b|\bwhile\b|\bbut\b|\bwhereas\b|(?=\bthe other\b)|(?=\banother\b)/i);
  let children = []; // [{ name, hits: [{ word, topics }] }]
  for (const clause of clauses) {
    const hits = findInterests(lower(clause)).map(({ word, topics }) => ({ word, topics }));
    if (!hits.length) continue;
    const previous = children.at(-1);
    if (previous && !CHILD_VERB.test(clause)) previous.hits.push(...hits);
    else children.push({ name: readName(clause), hits });
  }

  // How many children? Said outright ("two kids"), or "kids" with one interest each ("my kids: football and robots").
  const plural = /\b(kids|children|siblings|boys|girls|sons|daughters)\b/i.test(message);
  const totalHits = children.reduce((sum, child) => sum + child.hits.length, 0);
  const target = childCount || (plural && children.length < 2 ? Math.min(4, totalHits) : null);

  if (target) {
    // Too few: give a child's extra interests to new children ("two kids who love art and stories").
    while (children.length < target) {
      const donor = children.findLast((child) => child.hits.length > 1);
      if (!donor) break;
      children.push({ name: null, hits: [donor.hits.pop()] });
    }
    // Still too few: they share the same interests ("twins who both love football").
    while (children.length && children.length < target) children.push({ name: null, hits: [...children.at(-1).hits] });
    // Too many: fold the extra ones into the child before.
    while (children.length > target) {
      const extra = children.pop();
      children.at(-1).hits.push(...extra.hits);
      children.at(-1).name ||= extra.name;
    }
  }

  return children.slice(0, 4).map((child) => ({
    name: child.name,
    interest: child.hits.map((hit) => hit.word).join(' and '),
    topics: [...new Set(child.hits.flatMap((hit) => hit.topics))],
  }));
}

// ---------- Finding a lesson the parent named ----------

// "add Chess Quest", "open the robot one", "add the second one" (from the last results shown).
export function findNamedLessons(text, lessons, lastLessonIds = []) {
  const shown = lastLessonIds.map((id) => lessons.find((lesson) => lesson._id.toString() === id)).filter(Boolean);

  const ordinal = text.match(/\b(first|1st|second|2nd|third|3rd|fourth|4th|last)\b|\bnumber (one|two|three|four|[1-4])\b/);
  if (ordinal && shown.length) {
    const word = ordinal[1] || ordinal[2];
    const index = word === 'last' ? shown.length - 1 : ORDINALS[word] ?? Number(word) - 1;
    if (shown[index]) return [shown[index]];
  }

  const byTitle = lessons.filter((lesson) => {
    const title = lower(lesson.title).replace(/&/g, 'and');
    if (text.replace(/&/g, 'and').includes(title)) return true;
    const words = title.split(/\W+/).filter((word) => word.length >= 4);
    return words.length > 0 && words.every((word) => text.includes(word));
  });
  if (byTitle.length) return byTitle;

  // "add the chess one": a topic word that points at exactly one lesson
  const topics = new Set(findInterests(text).flatMap((hit) => hit.topics));
  const byTopic = lessons.filter((lesson) => topics.has(lesson.topic));
  if (byTopic.length === 1) return byTopic;
  // Among the results just shown, a topic word narrows it down too.
  const shownByTopic = shown.filter((lesson) => topics.has(lesson.topic));
  if (shownByTopic.length) return shownByTopic.slice(0, 1);

  if (/\b(it|that|this|that one|this one|them|those|these)\b/.test(text) && shown.length) {
    return /\b(them|those|these|all)\b/.test(text) ? shown : [shown[0]];
  }
  return [];
}

// ---------- Plain commands ----------

const NAV_WORDS = [
  ['how', /\b(how (does )?(it|booking|this) works?|how do i book|steps)\b/],
  ['bookings', /\b(my (bookings?|orders?|classes)|bookings|booked classes|what have i booked)\b/],
  ['interests', /\b((edit|change|update) (my |our |the )?(interests|preferences|profile|family|kids|children)|personali[sz]e|onboarding)\b/],
  ['signin', /\b(sign ?in|log ?in|sign ?up|register|create (an )?account|my account)\b/],
  ['cart', /\b(cart|basket|bag|checkout|check out)\b/],
  ['home', /\b(home|start|beginning|main page|landing|top of the page|top)\b/],
  ['stops', /\b(stops?|neighbourhoods?|near me|nearest|map)\b/],
  ['worlds', /\bworlds?\b/],
  ['why', /\b(small by design|why questlings|why)\b/],
  ['guides', /\b(guides?|teachers?|tutors?|coaches)\b/],
  ['classes', /\b(all (the )?classes|class list|all lessons|every class|classes|lessons|activities)\b/],
  ['book', /\b(bottom|end of the page|footer)\b/],
];

const SECTION_NAMES = {
  home: 'the top', cart: 'your cart', bookings: 'your bookings', interests: "your family's interests", signin: 'sign in', stops: 'the stops', worlds: 'the five worlds', classes: 'all classes',
  how: 'how booking works', why: 'small by design', guides: 'the guides', book: 'the end of the page',
};

// Returns a full answer for a plain command, or null when the message is a request for classes.
export function readCommand(message, { lessons, lastLessonIds, hasPlan }) {
  const text = lower(message).trim().replace(/[.!?]+$/, '');
  const hasInterests = findInterests(text).length > 0;

  if (/^(help|what can (i|you) (say|do|ask)|what do i say|how does this work)\b/.test(text)) {
    return { reply: `I can find classes, plan for your children and move around the page. ${HELP_REPLY}`, action: null };
  }

  if (/^(stop|cancel|close|never ?mind|that's all|that is all|bye|goodbye|thanks|thank you)\b/.test(text)) {
    return { reply: 'Okay. Tap the orb whenever you need me.', action: { type: 'close' } };
  }

  const theme = text.match(/\b(dark|light|night|day)\s*(mode|theme)\b/) || text.match(/\blights? (on|off)\b/);
  if (theme) {
    const value = ['light', 'day', 'on'].includes(theme[1]) ? 'light' : 'dark';
    return { reply: `${value === 'light' ? 'Light' : 'Dark'} mode it is.`, action: { type: 'theme', theme: value } };
  }

  const scroll = text.match(/\bscroll (up|down)\b|\b(up|down) a bit\b|\b(next|previous) section\b/);
  if (scroll) {
    const direction = [scroll[1], scroll[2]].includes('up') || scroll[3] === 'previous' ? 'up' : 'down';
    return { reply: direction === 'up' ? 'Scrolling up.' : 'Scrolling down.', action: { type: 'scroll', direction } };
  }

  if (/\b(sign|log) ?out\b/.test(text)) {
    return { reply: 'Signing you out.', action: { type: 'sign_out' } };
  }

  if (/\b(what's|what is|what have i got|what do i have) in (my|the) (cart|basket)\b|\b(read|tell me) (out )?(my|the) (cart|basket)\b|\bhow much is (my|the) (cart|basket)\b/.test(text)) {
    return { reply: '', action: { type: 'cart_summary' } };
  }

  if (/\b(add|book|get) (the|this|that|my) (whole )?plan\b|\badd (it )?all\b.*\bplan\b/.test(text)) {
    return hasPlan
      ? { reply: 'Adding the whole plan to your cart.', action: { type: 'add_plan' } }
      : { reply: 'There is no plan yet. Try: plan for two kids, one likes drums and one likes chess.', action: null };
  }

  if (/\b(add|put|get|reserve)\b/.test(text) && !/\bplan\b/.test(text)) {
    const found = findNamedLessons(text, lessons, lastLessonIds);
    if (found.length) {
      const open = found.filter((lesson) => lesson.space > 0);
      if (!open.length) return { reply: `Sorry, ${found[0].title} is fully booked.`, action: null };
      return {
        reply: `Added ${listTitles(open)} to your cart.`,
        action: { type: 'add', lessonIds: open.map((lesson) => lesson._id.toString()) },
      };
    }
    if (!hasInterests) return { reply: 'Which class should I add? Say its name, or "the first one" after a search.', action: null };
  }

  if (/^(open|show me|tell me (more )?about|more about|details (for|of|on|about)|what is|what's)\b/.test(text)) {
    const found = findNamedLessons(text, lessons, lastLessonIds);
    const ordinal = text.match(/\b(first|second|third|fourth|last)\b/);
    if (!found.length && ordinal) {
      return {
        reply: lastLessonIds.length
          ? `I only showed you ${lastLessonIds.length === 1 ? 'one class' : `${lastLessonIds.length} classes`}. Which one did you mean?`
          : 'Ask me for some classes first, then tell me which one to open.',
        action: null,
      };
    }
    if (found.length === 1 && (/\b(first|second|third|fourth|last|it|that|this)\b/.test(text) || !hasInterests || text.includes(lower(found[0].title)))) {
      return {
        reply: `Here's ${found[0].title}.`,
        action: { type: 'open', lessonId: found[0]._id.toString() },
        results: [{ lesson: found[0], reason: describe(found[0]) }],
      };
    }
  }

  if (/\bsort\b|\border by\b|\b(cheapest|most expensive|priciest|dearest) first\b/.test(text) && !hasInterests) {
    const by = /\bprice|cheap|expensive|pricie|dearest\b/.test(text) ? 'price'
      : /\bspace/.test(text) ? 'spaces'
      : /\blocation|stop|place\b/.test(text) ? 'location'
      : 'topic';
    const order = /\b(descending|high to low|most expensive|priciest|dearest|z to a|most spaces)\b/.test(text) ? 'desc' : 'asc';
    const label = { price: 'price', spaces: 'spaces left', location: 'location', topic: 'subject' }[by];
    return { reply: `Sorted by ${label}, ${order === 'asc' ? 'lowest' : 'highest'} first.`, action: { type: 'sort', by, order } };
  }

  // Navigation: "take me to my cart", "show the guides", or just "cart".
  const verb = /\b(go|take me|bring me|show( me)?|open|jump|navigate|back|move|head)\b/.test(text);
  const short = text.split(/\s+/).length <= 3;
  const shopping = /\b(cheap|cheapest|under|below|less than|£|pounds)\b/.test(text);
  // Account pages and "how it works" are clear enough without "go to" ("what have I booked?").
  const target = NAV_WORDS.find(([, pattern]) => pattern.test(text));
  const clear = target && ['bookings', 'interests', 'signin', 'how'].includes(target[0]);
  if ((verb || short || clear) && !hasInterests && !shopping) {
    if (target) {
      return { reply: `Taking you to ${SECTION_NAMES[target[0]]}.`, action: { type: 'navigate', target: target[0] } };
    }
  }

  return null;
}

// ---------- Words for answers ----------

export function listTitles(lessons) {
  const titles = lessons.map((lesson) => lesson.title);
  return titles.length <= 1 ? titles.join('') : `${titles.slice(0, -1).join(', ')} and ${titles.at(-1)}`;
}

export function describe(lesson) {
  const spaces = lesson.space === 1 ? '1 space left' : `${lesson.space} spaces left`;
  const teacher = lesson.teacherName ? ` with ${lesson.teacherName}` : '';
  return `${lesson.topic}${teacher} in ${lesson.location}, £${lesson.price}, ${spaces}.`;
}
