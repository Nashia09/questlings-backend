import { Router } from 'express';
import { collection } from '../db.js';
import { HttpError } from '../errors.js';
import { checkPassword, createToken, hashPassword, publicUser } from '../auth.js';
import { requireAuth } from '../middleware/auth.js';
import { validateLogin, validateRegistration } from '../validation.js';

export const authRouter = Router();

// POST /auth/register { name, email, password } → { token, user }
authRouter.post('/register', async (req, res) => {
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
authRouter.post('/login', async (req, res) => {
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
