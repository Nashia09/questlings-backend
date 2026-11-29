import { Router } from 'express';
import { collection } from '../db.js';
import { HttpError } from '../errors.js';
import { checkPassword, createToken, hashPassword, publicUser } from '../auth.js';
import { requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { validateLogin, validateRegistration } from '../validation.js';
import { methodNotAllowed } from '../middleware/errors.js';

export const authRouter = Router();

const attempts = rateLimit({ windowMs: 15 * 60_000, max: 20, message: 'Too many attempts. Please wait a few minutes and try again.' });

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

authRouter.post('/login', attempts, async (req, res) => {
  const { email, password } = validateLogin(req.body);
  const user = await collection('users').findOne({ email });

  if (!user || !(await checkPassword(password, user.passwordHash))) {
    throw new HttpError(401, 'Email or password is incorrect');
  }

  res.json({ token: createToken(user), user: publicUser(user) });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json(publicUser(req.user));
});

authRouter.all('/register', methodNotAllowed('POST'));
authRouter.all('/login', methodNotAllowed('POST'));
authRouter.all('/me', methodNotAllowed('GET'));
