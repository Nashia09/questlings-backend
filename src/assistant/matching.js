// Ranks the real lessons against what the parent asked for. Used by the built-in rules,
// and to fill a Quest Plan's choices when Claude isn't available.
import { describe, listTitles } from './rules.js';

// Hard limits first (stop, price, teacher, world), then interests decide the order.
function applyLimits(lessons, criteria) {
  return lessons.filter(
    (lesson) =>
      (!criteria.stops.length || criteria.stops.includes(lesson.location)) &&
      (criteria.maxPrice === null || lesson.price <= criteria.maxPrice) &&
      (!criteria.teacherIds.length || criteria.teacherIds.includes(lesson.teacherId?.toString())) &&
      (!criteria.worlds.length || criteria.worlds.includes(lesson.world)),
  );
}

function score(lesson, topics) {
  return topics.includes(lesson.topic) ? 10 : 0;
}

function byScoreThenPrice(topics, cheapest) {
  return (a, b) =>
    (cheapest ? a.price - b.price : 0) || score(b, topics) - score(a, topics) || a.price - b.price || a.title.localeCompare(b.title);
}

// "Something for a child who loves Lego in Hendon" → up to four lessons with a reason each.
export function recommend(criteria, lessons) {
  const topics = [...new Set(criteria.interests.flatMap((hit) => hit.topics))];
  const words = criteria.interests.map((hit) => hit.word);
  const hasLimits = criteria.stops.length || criteria.maxPrice !== null || criteria.teacherIds.length || criteria.worlds.length;
  if (!topics.length && !hasLimits && !criteria.cheapest) {
    return {
      reply: "Sorry, I didn't catch that. Tell me what your child enjoys, like Lego, drawing, drums or football, or say \"help\".",
      results: [],
    };
  }
  const limited = applyLimits(lessons, criteria);
  const wanted = topics.length ? limited.filter((lesson) => score(lesson, topics) > 0) : limited;
  const open = wanted.filter((lesson) => lesson.space > 0).sort(byScoreThenPrice(topics, criteria.cheapest));
  const full = wanted.filter((lesson) => lesson.space === 0);

  const reason = (lesson) => (topics.includes(lesson.topic) ? `Matches "${words.find((word, i) => criteria.interests[i].topics.includes(lesson.topic))}". ` : '') + describe(lesson);

  if (open.length) {
    const picks = open.slice(0, 4);
    const fullNote = full.length ? ` ${listTitles(full)} ${full.length === 1 ? 'is' : 'are'} fully booked.` : '';
    return {
      reply: `${intro(picks.length)} ${picks[0].title} in ${picks[0].location} for £${picks[0].price}${picks.length > 1 ? `, plus ${picks.length - 1} more` : ''}.${fullNote}`,
      results: picks.map((lesson) => ({ lesson, reason: reason(lesson) })),
    };
  }

  // Nothing fits every limit: drop the limits and say so, rather than coming back empty-handed.
  if (topics.length && hasLimits) {
    const relaxed = lessons.filter((lesson) => score(lesson, topics) > 0 && lesson.space > 0).sort(byScoreThenPrice(topics, criteria.cheapest));
    if (relaxed.length) {
      return {
        reply: `Nothing matches all of that, but ${relaxed[0].title} is close: ${describe(relaxed[0])}`,
        results: relaxed.slice(0, 4).map((lesson) => ({ lesson, reason: reason(lesson) })),
      };
    }
  }

  if (full.length) {
    return { reply: `${listTitles(full)} would be perfect, but ${full.length === 1 ? "it's" : "they're"} fully booked right now.`, results: [] };
  }
  return {
    reply: "I couldn't match that to a class. Tell me what your child enjoys, like Lego, drawing, drums or football.",
    results: [],
  };
}

function intro(count) {
  return count === 1 ? 'I found one:' : `I found ${count}. Top pick:`;
}

// Classes that would suit this child but are fully booked, so the answer can say so.
export function fullFor(child, lessons) {
  return lessons.filter((lesson) => child.topics.includes(lesson.topic) && lesson.space === 0).map((lesson) => lesson.title);
}

// A Quest Plan child's choices, best first: lessons in their topics, cheapest first.
export function candidatesFor(child, lessons, criteria) {
  const limited = applyLimits(lessons, { ...criteria, maxPrice: null });
  return limited
    .filter((lesson) => child.topics.includes(lesson.topic) && lesson.space > 0)
    .sort((a, b) => child.topics.indexOf(a.topic) - child.topics.indexOf(b.topic) || a.price - b.price)
    .slice(0, 4);
}
