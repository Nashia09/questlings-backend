import { Router } from 'express';
import { collection } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

export const accountRouter = Router();

// GET /account/orders → the signed-in parent's bookings, newest first
accountRouter.get('/orders', requireAuth, async (req, res) => {
  const orders = await collection('orders')
    .find({ userId: req.user._id, status: 'confirmed' })
    .sort({ createdAt: -1 })
    .toArray();
  res.json(orders);
});
