import { Router } from 'express';
import { collection } from '../db.js';
import { methodNotAllowed } from '../middleware/errors.js';

export const teachersRouter = Router();

teachersRouter.get('/', async (req, res) => {
  const teachers = await collection('teachers').find().sort({ firstName: 1 }).toArray();
  res.json(teachers);
});

teachersRouter.all('/', methodNotAllowed('GET'));
