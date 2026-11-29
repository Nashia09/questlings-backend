import { Router } from 'express';
import { answer } from '../assistant/index.js';
import { claudeEnabled } from '../assistant/claude.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { validateAssistantRequest } from '../validation.js';
import { methodNotAllowed } from '../middleware/errors.js';

export const assistantRouter = Router();

assistantRouter.get('/', (req, res) => {
  res.json({ ai: claudeEnabled() });
});

assistantRouter.post(
  '/',
  rateLimit({ windowMs: 60_000, max: 20, message: "You're asking very quickly! Please wait a moment." }),
  async (req, res) => {
    res.json(await answer(validateAssistantRequest(req.body), req.user));
  },
);

assistantRouter.all('/', methodNotAllowed('GET', 'POST'));
