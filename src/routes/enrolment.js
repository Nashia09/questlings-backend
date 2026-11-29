import { Router } from 'express';
import { collection } from '../db.js';
import { HttpError } from '../errors.js';
import { COMPLETED_STATUSES, parseObjectId } from '../validation.js';
import { methodNotAllowed } from '../middleware/errors.js';

export const enrolmentRouter = Router();

enrolmentRouter.get('/:lessonid', async (req, res) => {
  const lessonId = parseObjectId(req.params.lessonid, 'lesson id');

  const lesson = await collection('lessons').findOne({ _id: lessonId }, { projection: { title: 1 } });
  if (!lesson) throw new HttpError(404, 'Lesson not found');

  const [totals] = await collection('orders')
    .aggregate([
      { $match: { status: { $in: COMPLETED_STATUSES }, 'items.lessonId': lessonId } },
      { $unwind: '$items' },
      { $match: { 'items.lessonId': lessonId } },
      { $group: { _id: null, purchased: { $sum: '$items.quantity' }, orders: { $sum: 1 } } },
    ])
    .toArray();

  res.json({
    lessonId,
    title: lesson.title,
    purchased: totals?.purchased ?? 0,
    orders: totals?.orders ?? 0,
  });
});

enrolmentRouter.all('/:lessonid', methodNotAllowed('GET'));
