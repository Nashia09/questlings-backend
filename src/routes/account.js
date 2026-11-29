import { Router } from 'express';
import { collection } from '../db.js';
import { HttpError } from '../errors.js';
import { requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { validateClaim, validateProfile } from '../validation.js';
import { publicUser } from '../auth.js';
import { loadCatalogue } from '../assistant/index.js';
import { personalPicks } from '../assistant/personal.js';
import { streakForUser, streakSentence } from '../streaks.js';
import { methodNotAllowed } from '../middleware/errors.js';

export const accountRouter = Router();

// GET /account/orders → the signed-in parent's bookings, newest first
accountRouter.get('/orders', requireAuth, async (req, res) => {
  const orders = await collection('orders')
    .find({ userId: req.user._id, status: 'confirmed' })
    .sort({ createdAt: -1 })
    .toArray();
  res.json(orders);
});

// POST /account/orders/claim { reference, phone } → the booking, now on this account.
// For bookings made as a guest (before signing up). Both the reference and the phone number
// on the booking must match, and it must not belong to anyone yet. Limited so references
// can't be guessed by trying many.
accountRouter.post(
  '/orders/claim',
  requireAuth,
  rateLimit({ windowMs: 15 * 60_000, max: 10, message: 'Too many tries. Please wait a few minutes and try again.' }),
  async (req, res) => {
    const { reference, phone } = validateClaim(req.body);

    // Older guest orders may have no userId field at all; { userId: null } matches those too.
    const guestOrders = await collection('orders').find({ userId: null, phone, status: 'confirmed' }).toArray();
    const order = guestOrders.find((candidate) => candidate._id.toString().endsWith(reference));
    if (!order) {
      throw new HttpError(404, "We couldn't find a guest booking with that reference and phone number.");
    }

    await collection('orders').updateOne(
      { _id: order._id, userId: null },
      { $set: { userId: req.user._id, updatedAt: new Date() } },
    );
    res.json({ ...order, userId: req.user._id });
  },
);

// PUT /account/profile { children, stops, maxPrice } → the updated user.
// Saved from onboarding (and when the parent edits it later from My bookings).
accountRouter.put('/profile', requireAuth, async (req, res) => {
  const [topics, stops] = await Promise.all([
    collection('lessons').distinct('topic'),
    collection('lessons').distinct('location'),
  ]);
  const profile = validateProfile(req.body, { topics, stops });

  const user = await collection('users').findOneAndUpdate(
    { _id: req.user._id },
    { $set: { profile: { ...profile, updatedAt: new Date() } } },
    { returnDocument: 'after', projection: { passwordHash: 0 } },
  );
  res.json(publicUser(user));
});

// GET /account/recommendations → { children: [{ name, interests, picks: [{ lesson, reason }], notes }], plan }
// Classes picked for each child from their profile, using the live lessons.
accountRouter.get('/recommendations', requireAuth, async (req, res) => {
  if (!req.user.profile) throw new HttpError(404, 'Tell us what your children enjoy first');
  const { lessons } = await loadCatalogue();
  const { children, plan } = personalPicks(req.user.profile, lessons);

  const clean = (lesson) => ({ ...lesson, _id: lesson._id.toString(), teacherId: lesson.teacherId?.toString() });
  res.json({
    children: children.map((child) => ({ ...child, picks: child.picks.map((pick) => ({ ...pick, lesson: clean(pick.lesson) })) })),
    plan: plan && { ...plan, children: plan.children.map((child) => ({ ...child, lesson: clean(child.lesson) })) },
  });
});

// GET /account/streak → { current, best, bookedThisWeek, weeks, badges, next, sentence }
// Weeks in a row (Monday to Sunday, London time) with a confirmed booking.
accountRouter.get('/streak', requireAuth, async (req, res) => {
  const streak = await streakForUser(req.user._id);
  res.json({ ...streak, sentence: streakSentence(streak) });
});

// The right paths with the wrong method (e.g. DELETE): 405 and the methods that work.
accountRouter.all('/orders', methodNotAllowed('GET'));
accountRouter.all('/orders/claim', methodNotAllowed('POST'));
accountRouter.all('/profile', methodNotAllowed('PUT'));
accountRouter.all('/recommendations', methodNotAllowed('GET'));
accountRouter.all('/streak', methodNotAllowed('GET'));
