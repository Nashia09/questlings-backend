// Weekly adventure streaks: how many weeks in a row a parent has had a confirmed booking.
// Weeks run Monday to Sunday in London time. A streak is still alive during the current
// week even before this week's booking, so it only breaks once a whole week passes with none.
import { collection } from './db.js';
import { COMPLETED_STATUSES } from './validation.js';

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;

export const MILESTONES = [
  { weeks: 2, name: 'Getting going', icon: 'star' },
  { weeks: 4, name: 'A month of quests', icon: 'medal' },
  { weeks: 8, name: 'Quest regular', icon: 'trophy' },
  { weeks: 12, name: 'Term champion', icon: 'rocket' },
];

// The Monday that starts the London week containing `date`, as a UTC timestamp (a stable key).
const londonDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
export function weekStart(date) {
  const parts = Object.fromEntries(londonDate.formatToParts(date).map((part) => [part.type, part.value]));
  const day = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
  const weekday = (new Date(day).getUTCDay() + 6) % 7; // Monday = 0
  return day - weekday * DAY;
}

// Works out the streak from the dates of a parent's confirmed bookings.
export function streakFrom(bookingDates, now = new Date()) {
  const counts = new Map();
  for (const date of bookingDates) {
    const key = weekStart(date);
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const thisWeek = weekStart(now);
  const bookedThisWeek = counts.has(thisWeek);

  // Count back from this week, or from last week if this week has no booking yet.
  let current = 0;
  for (let week = bookedThisWeek ? thisWeek : thisWeek - WEEK; counts.has(week); week -= WEEK) current += 1;

  // The longest run ever.
  let best = 0;
  let run = 0;
  let previous = null;
  for (const week of [...counts.keys()].sort((a, b) => a - b)) {
    run = previous !== null && week - previous === WEEK ? run + 1 : 1;
    best = Math.max(best, run);
    previous = week;
  }

  // The last 8 weeks, oldest first, for the strip of dots.
  const weeks = [];
  for (let i = 7; i >= 0; i -= 1) {
    const start = thisWeek - i * WEEK;
    weeks.push({ start: new Date(start).toISOString().slice(0, 10), bookings: counts.get(start) || 0, current: i === 0 });
  }

  return {
    current,
    best,
    bookedThisWeek,
    weeks,
    badges: MILESTONES.filter((milestone) => best >= milestone.weeks),
    next: MILESTONES.find((milestone) => milestone.weeks > current) || null,
  };
}

export async function streakForUser(userId, now = new Date()) {
  const orders = await collection('orders')
    .find({ userId, status: { $in: COMPLETED_STATUSES } }, { projection: { createdAt: 1 } })
    .toArray();
  return streakFrom(orders.map((order) => order.createdAt), now);
}

// One sentence about the streak, for the assistant and the My bookings card.
export function streakSentence(streak) {
  if (!streak.current) {
    return streak.best
      ? `Your streak has ended (your best was ${streak.best} ${streak.best === 1 ? 'week' : 'weeks'}). Book a class this week to start a new one.`
      : 'You haven’t started a streak yet. Book a class this week to start one.';
  }
  const keep = streak.bookedThisWeek ? 'This week is booked.' : 'Book a class this week to keep it going.';
  const toGo = streak.next ? streak.next.weeks - streak.current : 0;
  const next = streak.next ? ` ${toGo} more ${toGo === 1 ? 'week' : 'weeks'} to reach “${streak.next.name}”.` : '';
  return `You’re on a ${streak.current}-week streak. ${keep}${next}`;
}
