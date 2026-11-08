import { Router } from 'express';
import { collection } from '../db.js';
import { HttpError } from '../errors.js';
import { requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { validateClaim } from '../validation.js';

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
