// Stripe Checkout in TEST mode, called with plain fetch (no Stripe SDK).
//   1. POST /payments/checkout  → creates a Stripe Checkout page for a booking and returns its URL
//   2. The parent pays on Stripe's page with a test card (4242 4242 4242 4242)
//   3. Stripe sends them back to the site with ?payment=success&session_id=…
//   4. GET /payments/verify     → asks Stripe whether that session was paid, then marks the order paid
import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { config } from '../config.js';
import { collection } from '../db.js';
import { HttpError } from '../errors.js';
import { requireAuth } from '../middleware/auth.js';
import { parseObjectId } from '../validation.js';
import { methodNotAllowed } from '../middleware/errors.js';

export const paymentsRouter = Router();

async function stripe(path, form) {
  if (!config.stripeSecretKey) {
    throw new HttpError(503, 'Payments are not set up yet. Add a Stripe test key (STRIPE_SECRET_KEY) to the backend .env file.');
  }
  // Coursework safety net: never talk to Stripe with a live key, so real money can't move.
  if (!config.stripeSecretKey.startsWith('sk_test_')) {
    throw new HttpError(503, 'Only Stripe test keys (sk_test_…) are allowed.');
  }

  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: form ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${config.stripeSecretKey}`,
      ...(form && { 'Content-Type': 'application/x-www-form-urlencoded' }),
    },
    body: form ? new URLSearchParams(form) : undefined,
  });
  const data = await response.json();
  if (!response.ok) {
    console.error('Stripe error:', data.error?.message);
    throw new HttpError(502, 'The payment provider returned an error. Please try again.');
  }
  return data;
}

// The page Stripe returns to must be one of our own sites, never an address chosen by someone else.
function checkReturnUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError(400, 'returnUrl must be a full web address');
  }
  const allowed = config.allowedOrigins.includes('*') || config.allowedOrigins.includes(url.origin);
  if (!['http:', 'https:'].includes(url.protocol) || !allowed) {
    throw new HttpError(400, 'returnUrl is not one of the allowed sites');
  }
  url.hash = '';
  return url;
}

// POST /payments/checkout { orderId, returnUrl, phone? } → { url }
// A guest booking can be claimed by a signed-in parent who knows the phone number on it.
paymentsRouter.post('/checkout', requireAuth, async (req, res) => {
  const orderId = parseObjectId(req.body?.orderId, 'orderId');
  const returnUrl = checkReturnUrl(req.body?.returnUrl);

  const order = await collection('orders').findOne({ _id: orderId });
  if (!order) throw new HttpError(404, 'Booking not found');
  if (order.status !== 'confirmed') throw new HttpError(409, 'This booking is not confirmed yet');
  if (order.paymentStatus === 'paid') throw new HttpError(409, 'This booking is already paid');

  if (order.userId && !order.userId.equals(req.user._id)) {
    throw new HttpError(403, 'This booking belongs to another account');
  }
  if (!order.userId && req.body?.phone !== order.phone) {
    throw new HttpError(403, 'Enter the phone number used for this booking to link it to your account');
  }

  const success = new URL(returnUrl);
  success.searchParams.set('payment', 'success');
  const cancel = new URL(returnUrl);
  cancel.searchParams.set('payment', 'cancelled');
  cancel.searchParams.set('order', orderId.toString());

  const form = {
    mode: 'payment',
    // Stripe swaps {CHECKOUT_SESSION_ID} for the real id when it sends the parent back.
    success_url: `${success.href}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: cancel.href,
    client_reference_id: orderId.toString(),
    'metadata[orderId]': orderId.toString(),
    customer_email: req.user.email,
  };
  order.items.forEach((item, i) => {
    form[`line_items[${i}][quantity]`] = item.quantity;
    form[`line_items[${i}][price_data][currency]`] = 'gbp';
    form[`line_items[${i}][price_data][unit_amount]`] = Math.round(item.price * 100); // in pence
    form[`line_items[${i}][price_data][product_data][name]`] = `${item.title} (1 space)`;
  });

  const session = await stripe('checkout/sessions', form);

  await collection('orders').updateOne(
    { _id: orderId },
    { $set: { userId: req.user._id, paymentStatus: 'awaiting', stripeSessionId: session.id, updatedAt: new Date() } },
  );

  res.json({ url: session.url });
});

// GET /payments/verify?session_id=cs_test_… → { paid, order }
paymentsRouter.get('/verify', requireAuth, async (req, res) => {
  const sessionId = String(req.query.session_id || '');
  if (!/^cs_test_[A-Za-z0-9]+$/.test(sessionId)) throw new HttpError(400, 'session_id is not a Stripe test checkout session');

  const session = await stripe(`checkout/sessions/${sessionId}`);
  const orderId = session.metadata?.orderId;
  if (!orderId || !ObjectId.isValid(orderId)) throw new HttpError(400, 'This payment is not linked to a booking');

  const order = await collection('orders').findOne({ _id: new ObjectId(orderId), userId: req.user._id });
  if (!order) throw new HttpError(404, 'Booking not found for this account');

  const paid = session.payment_status === 'paid';
  if (paid && order.paymentStatus !== 'paid') {
    await collection('orders').updateOne(
      { _id: order._id },
      { $set: { paymentStatus: 'paid', paidAt: new Date(), updatedAt: new Date() } },
    );
    order.paymentStatus = 'paid';
  }

  res.json({ paid, order });
});

// The right paths with the wrong method (e.g. DELETE): 405 and the methods that work.
paymentsRouter.all('/checkout', methodNotAllowed('POST'));
paymentsRouter.all('/verify', methodNotAllowed('GET'));
