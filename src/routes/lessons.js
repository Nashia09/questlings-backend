import { Router } from 'express';
import { collection } from '../db.js';
import { HttpError } from '../errors.js';
import { WORLDS, parseObjectId, validateLessonUpdate } from '../validation.js';
import { getLessonSessions } from './sessions.js';
import { methodNotAllowed } from '../middleware/errors.js';

export const lessonsRouter = Router();

lessonsRouter.get('/:id/sessions', getLessonSessions);

// GET /lessons/:id/related → up to 3 other classes with spaces, each with a reason:
// the same world, the same guide or the same stop, and (signed in) what their children enjoy.
lessonsRouter.get('/:id/related', async (req, res) => {
  const id = parseObjectId(req.params.id, 'lesson id');
  const [lesson, others, teachers] = await Promise.all([
    collection('lessons').findOne({ _id: id }),
    collection('lessons').find({ _id: { $ne: id }, space: { $gt: 0 } }).toArray(),
    collection('teachers').find().toArray(),
  ]);
  if (!lesson) throw new HttpError(404, 'Lesson not found');

  const guide = teachers.find((teacher) => teacher._id.equals(lesson.teacherId));
  const enjoyed = new Set((req.user?.profile?.children || []).flatMap((child) => child.interests));

  const scored = others.map((other) => {
    const reasons = [];
    let score = 0;
    if (enjoyed.has(other.topic)) { score += 4; reasons.push('Your family enjoys ' + other.topic.toLowerCase()); }
    if (other.world === lesson.world) { score += 3; reasons.push('Same skill world'); }
    if (guide && other.teacherId?.equals(guide._id)) { score += 2; reasons.push(`Also with ${guide.firstName}`); }
    if (other.location === lesson.location) { score += 1; reasons.push(`Also at ${other.location}`); }
    return { lesson: other, score, reason: reasons.slice(0, 2).join(' · ') };
  });

  const related = scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.lesson.price - b.lesson.price)
    .slice(0, 3);
  res.json(related);
});

// Makes user text safe to use inside a regular expression ("C++" should not break the search).
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Full-text search across title, topic, location, price and space.
// price and space are numbers, so we search their text form: "3" matches £35, £30 and 3 spaces.
function searchFilter(term) {
  const pattern = escapeRegex(term.replace(/^£/, ''));
  const regex = new RegExp(pattern, 'i');
  return {
    $or: [
      { title: regex },
      { topic: regex },
      { location: regex },
      { $expr: { $regexMatch: { input: { $toString: '$price' }, regex: pattern, options: 'i' } } },
      { $expr: { $regexMatch: { input: { $toString: '$space' }, regex: pattern, options: 'i' } } },
    ],
  };
}

// GET /lessons                      → every lesson
// GET /lessons?search=hendon        → backend search
// GET /lessons?teacherId=<id>       → one teacher's lessons
// GET /lessons?world=inventor       → one skill world
// The filters can be combined.
lessonsRouter.get('/', async (req, res) => {
  const { search, teacherId, world } = req.query;
  const filter = {};

  if (typeof search === 'string' && search.trim()) {
    Object.assign(filter, searchFilter(search.trim()));
  }
  if (teacherId !== undefined) {
    filter.teacherId = parseObjectId(teacherId, 'teacherId');
  }
  if (world !== undefined) {
    if (!WORLDS.includes(world)) throw new HttpError(400, `world must be one of: ${WORLDS.join(', ')}`);
    filter.world = world;
  }

  const lessons = await collection('lessons').find(filter).sort({ title: 1 }).toArray();
  res.json(lessons);
});

lessonsRouter.get('/:id', async (req, res) => {
  const id = parseObjectId(req.params.id, 'lesson id');
  const lesson = await collection('lessons').findOne({ _id: id });
  if (!lesson) throw new HttpError(404, 'Lesson not found');
  res.json(lesson);
});

// PUT /lessons/:id sets any editable attribute to a new value,
// e.g. { "space": 3 } or { "topic": "Robotics", "location": "Hendon", "price": 40 }.
lessonsRouter.put('/:id', async (req, res) => {
  const id = parseObjectId(req.params.id, 'lesson id');
  const changes = validateLessonUpdate(req.body);

  if (changes.teacherId) {
    const teacher = await collection('teachers').findOne({ _id: changes.teacherId });
    if (!teacher) throw new HttpError(400, 'teacherId does not match a teacher');
  }

  const lesson = await collection('lessons').findOneAndUpdate(
    { _id: id },
    { $set: changes },
    { returnDocument: 'after' },
  );
  if (!lesson) throw new HttpError(404, 'Lesson not found');
  res.json(lesson);
});

// The right paths with the wrong method (e.g. DELETE): 405 and the methods that work.
lessonsRouter.all('/', methodNotAllowed('GET'));
lessonsRouter.all('/:id', methodNotAllowed('GET', 'PUT'));
lessonsRouter.all('/:id/sessions', methodNotAllowed('GET'));
lessonsRouter.all('/:id/related', methodNotAllowed('GET'));
