// Personal picks from the onboarding profile. For each child: the classes in the topics they
// enjoy (chosen in onboarding, plus any found in the "anything else?" note), at the parent's
// stops first, within their price, with spaces left. With two or more children, a Quest Plan
// puts one class per child together with the fewest stops.
import { findInterests } from './interests.js';
import { buildPlan } from './planner.js';
import { describe, listTitles } from './rules.js';

export function personalPicks(profile, lessons) {
  const atMyStop = (lesson) => profile.stops.length > 0 && profile.stops.includes(lesson.location);
  const affordable = (lesson) => profile.maxPrice === null || lesson.price <= profile.maxPrice;

  const children = profile.children.map((child, i) => {
    // Interests found in the note ("loves Lego and slime" → Robotics, Science), remembering the word used.
    const noted = new Map();
    for (const hit of findInterests((child.notes || '').toLowerCase())) {
      for (const topic of hit.topics) if (!noted.has(topic)) noted.set(topic, hit.word);
    }
    const topics = [...new Set([...child.interests, ...noted.keys()])];

    const matching = lessons.filter((lesson) => topics.includes(lesson.topic));
    const ranked = matching
      .filter((lesson) => lesson.space > 0 && affordable(lesson))
      .sort(
        (a, b) =>
          atMyStop(b) - atMyStop(a) ||
          // Interests picked on the tiles come before ones read from the note.
          child.interests.includes(b.topic) - child.interests.includes(a.topic) ||
          a.price - b.price ||
          a.title.localeCompare(b.title),
      );

    const why = (lesson) => {
      const because = child.interests.includes(lesson.topic) ? `Enjoys ${lesson.topic.toLowerCase()}` : `You mentioned "${noted.get(lesson.topic)}"`;
      const stop = atMyStop(lesson) ? ' · at one of your stops' : '';
      return `${because}${stop}. ${describe(lesson)}`;
    };

    const name = child.name || `Child ${i + 1}`;
    const picks = ranked.slice(0, 3);

    // Say why an interest they chose has no pick, rather than leaving it out silently.
    const notes = [];
    for (const topic of child.interests) {
      if (picks.some((lesson) => lesson.topic === topic)) continue;
      const inTopic = matching.filter((lesson) => lesson.topic === topic);
      const pricey = inTopic.filter((lesson) => lesson.space > 0 && !affordable(lesson)).sort((a, b) => a.price - b.price);
      const full = inTopic.filter((lesson) => lesson.space === 0);
      if (pricey.length) notes.push(`${pricey[0].title} (${topic.toLowerCase()}) is £${pricey[0].price}, above your £${profile.maxPrice} limit.`);
      else if (full.length) notes.push(`${listTitles(full)} (${topic.toLowerCase()}) ${full.length === 1 ? 'is' : 'are'} fully booked right now.`);
    }
    if (!picks.length && !notes.length) notes.push('No classes match yet. Try adding another interest.');

    return {
      name,
      interests: child.interests,
      fromNotes: [...noted.keys()].filter((topic) => !child.interests.includes(topic)),
      picks: picks.map((lesson) => ({ lesson, reason: why(lesson) })),
      notes,
      candidates: ranked.slice(0, 4),
    };
  });

  let plan = null;
  if (children.length > 1 && children.every((child) => child.candidates.length)) {
    plan = buildPlan(
      children.map((child) => ({ name: child.name, interest: child.interests.join(' and ').toLowerCase(), candidates: child.candidates })),
      { budget: null },
    );
  }

  return { children: children.map(({ candidates, ...child }) => child), plan };
}
