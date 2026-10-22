// Resets the database to the starting catalogue: `npm run seed`
// Warning: this deletes every lesson, teacher and order first.
import { connectToDatabase, closeDatabase } from '../src/db.js';
import { teachers, lessons } from './data.js';

const STARTING_SPACES = 5;

const db = await connectToDatabase();

try {
  await Promise.all([
    db.collection('lessons').deleteMany({}),
    db.collection('teachers').deleteMany({}),
    db.collection('orders').deleteMany({}),
  ]);

  const teacherIds = {};
  for (const { key, ...teacher } of teachers) {
    const { insertedId } = await db.collection('teachers').insertOne(teacher);
    teacherIds[key] = insertedId;
  }

  const lessonDocs = lessons.map(({ teacher, ...lesson }) => ({
    ...lesson,
    space: STARTING_SPACES,
    teacherId: teacherIds[teacher],
  }));
  await db.collection('lessons').insertMany(lessonDocs);

  // Speeds up GET /enrolment/:lessonid, which looks orders up by lesson.
  await db.collection('orders').createIndex({ 'items.lessonId': 1, status: 1 });

  console.log(`Seeded ${teachers.length} teachers and ${lessonDocs.length} lessons (orders cleared).`);
} finally {
  await closeDatabase();
}
