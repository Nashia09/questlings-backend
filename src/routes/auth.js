import { Router } from 'express';
import { collection } from '../db.js';
import { HttpError } from '../errors.js';
import { checkPassword, createToken, hashPassword, publicUser } from '../auth.js';
import { requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { validateLogin, validateRegistration } from '../validation.js';
import { methodNotAllowed } from '../middleware/errors.js';

export const authRouter = Router();

// Slows down password guessing: 20 sign-in or sign-up attempts per visitor every 15 minutes.
const attempts = rateLimit({ windowMs: 15 * 60_000, max: 20, message: 'Too many attempts. Please wait a few minutes and try again.' });

// POST /auth/register { name, email, password } → { token, user }
authRouter.post('/register', attempts, async (req, res) => {
  const { name, email, password } = validateRegistration(req.body);

  if (await collection('users').findOne({ email })) {
    throw new HttpError(409, 'An account with that email already exists. Try signing in.');
  }

  const user = { name, email, passwordHash: await hashPassword(password), role: 'parent', createdAt: new Date() };
  const { insertedId } = await collection('users').insertOne(user);
  user._id = insertedId;

  res.status(201).json({ token: createToken(user), user: publicUser(user) });
});

// POST /auth/login { email, password } → { token, user }
authRouter.post('/login', attempts, async (req, res) => {
  const { email, password } = validateLogin(req.body);
  const user = await collection('users').findOne({ email });

  // Same message whether the email or the password was wrong, so emails can't be probed.
  if (!user || !(await checkPassword(password, user.passwordHash))) {
    throw new HttpError(401, 'Email or password is incorrect');
  }

  res.json({ token: createToken(user), user: publicUser(user) });
});

// GET /auth/me → the signed-in user (used to restore a session when the page loads)
authRouter.get('/me', requireAuth, (req, res) => {
  res.json(publicUser(req.user));
});

// The right paths with the wrong method (e.g. DELETE): 405 and the methods that work.
authRouter.all('/register', methodNotAllowed('POST'));
authRouter.all('/login', methodNotAllowed('POST'));
authRouter.all('/me', methodNotAllowed('GET'));
