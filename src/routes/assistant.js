// POST /assistant { message, lastLessonIds?, hasPlan?, history? }
//   → { reply, action, results: [{ lesson, reason }], plan, source }
// The voice and text assistant on the site. See src/assistant/ for how a message is understood.
import { Router } from 'express';
import { answer } from '../assistant/index.js';
import { claudeEnabled } from '../assistant/claude.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { validateAssistantRequest } from '../validation.js';

export const assistantRouter = Router();

// GET /assistant → whether Claude is switched on, so the site can say which mode it's in.
assistantRouter.get('/', (req, res) => {
  res.json({ ai: claudeEnabled() });
});

assistantRouter.post(
  '/',
  rateLimit({ windowMs: 60_000, max: 20, message: "You're asking very quickly! Please wait a moment." }),
  async (req, res) => {
    res.json(await answer(validateAssistantRequest(req.body), req.user)); // req.user: signed in, or null
  },
);
