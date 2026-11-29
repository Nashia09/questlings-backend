import { STOPS } from './rules.js';

const MAX_COMBINATIONS = 5000;

function* combinations(lists, prefix = []) {
  if (prefix.length === lists.length) {
    yield prefix;
    return;
  }
  for (const [rank, lesson] of lists[prefix.length].entries()) {
    yield* combinations(lists, [...prefix, { lesson, rank }]);
  }
}

function evaluate(picks) {
  const total = picks.reduce((sum, pick) => sum + pick.lesson.price, 0);
  const stopIndexes = [...new Set(picks.map((pick) => STOPS.indexOf(pick.lesson.location)))].filter((i) => i >= 0);
  const span = stopIndexes.length ? Math.max(...stopIndexes) - Math.min(...stopIndexes) : 0;

  const needed = new Map();
  for (const { lesson } of picks) needed.set(lesson, (needed.get(lesson) || 0) + 1);
  const enoughSpaces = [...needed].every(([lesson, count]) => lesson.space >= count);

  const cost = picks.reduce((sum, pick) => sum + pick.rank * 10, 0) + (stopIndexes.length - 1) * 4 + span * 2 + total / 100;
  return { total, stopIndexes, enoughSpaces, cost };
}

export function buildPlan(children, { budget = null, oneStop = false } = {}) {
  const matched = children.filter((child) => child.candidates.length);
  const unmatched = children
    .filter((child) => !child.candidates.length)
    .map((child) => ({ name: child.name, interest: child.interest, full: child.full || [] }));
  if (!matched.length) return null;

  let best = null;
  let cheapest = null;
  let tried = 0;
  for (const picks of combinations(matched.map((child) => child.candidates))) {
    if (++tried > MAX_COMBINATIONS) break;
    const result = evaluate(picks);
    if (!result.enoughSpaces) continue;
    if (oneStop && result.stopIndexes.length > 1) result.cost += 20;
    if (!cheapest || result.total < cheapest.total) cheapest = { picks, ...result };
    if (budget !== null && result.total > budget) continue;
    if (!best || result.cost < best.cost) best = { picks, ...result };
  }

  const chosen = best || cheapest;
  if (!chosen) return null;

  return {
    children: matched.map((child, i) => ({
      name: child.name || `Child ${i + 1}`,
      interest: child.interest,
      lessonId: chosen.picks[i].lesson._id.toString(),
      lesson: chosen.picks[i].lesson,
    })),
    total: chosen.total,
    budget,
    withinBudget: budget === null || chosen.total <= budget,
    stops: chosen.stopIndexes.sort((a, b) => a - b).map((i) => STOPS[i]),
    oneStop,
    unmatched,
  };
}

export function planReply(plan) {
  const lines = plan.children.map((child) => `${child.name}: ${child.lesson.title} in ${child.lesson.location}, £${child.lesson.price}`);
  const stops = plan.stops.length === 1 ? `all at ${plan.stops[0]}` : `across ${plan.stops.length} stops`;
  let money = `£${plan.total} in total`;
  if (plan.budget !== null) {
    money += plan.withinBudget
      ? `, within your £${plan.budget} budget`
      : `. That's £${plan.total - plan.budget} over your £${plan.budget} budget; it's the cheapest match I could find`;
  }
  const missing = plan.unmatched
    .map((child) =>
      child.full.length
        ? ` ${child.full.join(' and ')} ${child.full.length === 1 ? 'is' : 'are'} fully booked, so there's nothing for ${child.interest} right now.`
        : ` I couldn't find a class for ${child.interest}.`,
    )
    .join('');
  const trip = plan.oneStop && plan.stops.length > 1 ? " Those classes don't share a stop, so it can't all be one trip." : '';
  return `Here's your Quest Plan. ${lines.join('. ')}. ${money}, ${stops}.${trip}${missing} Say "add the plan" to put it in your cart.`;
}
