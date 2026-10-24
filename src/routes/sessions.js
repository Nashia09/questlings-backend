import { collection } from '../db.js';
import { HttpError } from '../errors.js';
import { parseObjectId } from '../validation.js';

// Has this parent paid for a confirmed booking that includes the lesson?
export async function hasPaidBooking(userId, lessonId) {
  const order = await collection('orders').findOne({
    userId,
    status: 'confirmed',
    paymentStatus: 'paid',
    'items.lessonId': lessonId,
  });
  return Boolean(order);
}

// GET /lessons/:id/sessions → the class plan for one lesson.
// Everyone sees every session's title (the outline) and the full free preview session.
// The other sessions' content is only sent to a signed-in parent with a paid booking.
// The check happens here on the server, so hiding something in the browser isn't the only lock.
export async function getLessonSessions(req, res) {
  const lessonId = parseObjectId(req.params.id, 'lesson id');
  const lesson = await collection('lessons').findOne({ _id: lessonId }, { projection: { title: 1 } });
  if (!lesson) throw new HttpError(404, 'Lesson not found');

  const unlocked = req.user ? await hasPaidBooking(req.user._id, lessonId) : false;
  const sessions = await collection('sessions').find({ lessonId }).sort({ number: 1 }).toArray();

  res.json({
    lessonId,
    unlocked,
    sessions: sessions.map((session) =>
      unlocked || session.preview
        ? { ...session, locked: false }
        : { _id: session._id, lessonId, number: session.number, title: session.title, locked: true },
    ),
  });
}
