import { Router } from 'express';
import { collection } from '../db.js';
import { methodNotAllowed } from '../middleware/errors.js';

export const teachersRouter = Router();

// GET /teachers → every teacher. Use GET /lessons?teacherId=<id> for a teacher's lessons.
teachersRouter.get('/', async (req, res) => {
  const teachers = await collection('teachers').find().sort({ firstName: 1 }).toArray();
  res.json(teachers);
});

// The right paths with the wrong method (e.g. DELETE): 405 and the methods that work.
teachersRouter.all('/', methodNotAllowed('GET'));
