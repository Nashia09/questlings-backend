// The admin dashboard's API. Every route needs a signed-in admin (see requireAdmin).
//   GET  /admin/overview              → totals, how full each class is, interests, recent bookings
//   GET  /admin/orders?status=&q=     → bookings, newest first, filtered by status and search
//   PUT  /admin/orders/:id/cancel     → cancel a booking (a confirmed one gives its spaces back)
//   POST /admin/lessons               → add a class
//   PUT  /admin/lessons/:id           → edit a class
import { Router } from 'express';
import { collection } from '../db.js';
import { HttpError } from '../errors.js';
import { requireAdmin } from '../middleware/auth.js';
import { COMPLETED_STATUSES, ORDER_STATUSES, parseObjectId, validateLessonUpdate, validateNewLesson } from '../validation.js';
import { methodNotAllowed } from '../middleware/errors.js';

export const adminRouter = Router();
adminRouter.use(requireAdmin);

const money = (amount) => Math.round(amount * 100) / 100;

// ---------- Overview ----------

adminRouter.get('/overview', async (req, res) => {
  const [lessons, teachers, sold, totals, accounts, families, interests, recent] = await Promise.all([
    collection('lessons').find().sort({ title: 1 }).toArray(),
    collection('teachers').find().toArray(),

    // Spaces sold per lesson, from confirmed bookings.
    collection('orders')
      .aggregate([
        { $match: { status: { $in: COMPLETED_STATUSES } } },
        { $unwind: '$items' },
        { $group: { _id: '$items.lessonId', spaces: { $sum: '$items.quantity' }, revenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } } } },
      ])
      .toArray(),

    // Bookings, revenue, and how much of it is paid.
    collection('orders')
      .aggregate([
        { $match: { status: { $in: COMPLETED_STATUSES } } },
        {
          $group: {
            _id: null,
            bookings: { $sum: 1 },
            revenue: { $sum: '$total' },
            paid: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$total', 0] } },
            withAccount: { $sum: { $cond: [{ $ifNull: ['$userId', false] }, 1, 0] } },
          },
        },
      ])
      .toArray(),

    collection('users').countDocuments(),
    collection('users').countDocuments({ profile: { $exists: true, $ne: null } }),

    // What families said their children enjoy, from onboarding.
    collection('users')
      .aggregate([
        { $match: { profile: { $exists: true, $ne: null } } },
        { $unwind: '$profile.children' },
        { $unwind: '$profile.children.interests' },
        { $group: { _id: '$profile.children.interests', children: { $sum: 1 } } },
        { $sort: { children: -1, _id: 1 } },
      ])
      .toArray(),

    collection('orders').find({ status: { $in: COMPLETED_STATUSES } }).sort({ createdAt: -1 }).limit(6).toArray(),
  ]);

  const soldById = new Map(sold.map((row) => [row._id.toString(), row]));
  const teacherNames = new Map(teachers.map((teacher) => [teacher._id.toString(), `${teacher.firstName} ${teacher.lastName}`]));

  // A class's capacity is what's left plus what's been sold (each started with 5).
  const classes = lessons.map((lesson) => {
    const row = soldById.get(lesson._id.toString());
    const spacesSold = row?.spaces ?? 0;
    return {
      _id: lesson._id,
      title: lesson.title,
      topic: lesson.topic,
      location: lesson.location,
      world: lesson.world,
      teacher: teacherNames.get(lesson.teacherId?.toString()) || '',
      price: lesson.price,
      spacesLeft: lesson.space,
      spacesSold,
      capacity: lesson.space + spacesSold,
      revenue: money(row?.revenue ?? 0),
    };
  });

  const byStop = {};
  for (const item of classes) byStop[item.location] = (byStop[item.location] || 0) + item.spacesSold;

  const summary = totals[0] || { bookings: 0, revenue: 0, paid: 0, withAccount: 0 };
  res.json({
    totals: {
      bookings: summary.bookings,
      spacesSold: classes.reduce((sum, item) => sum + item.spacesSold, 0),
      spacesLeft: classes.reduce((sum, item) => sum + item.spacesLeft, 0),
      revenue: money(summary.revenue),
      paid: money(summary.paid),
      bookingsWithAccount: summary.withAccount,
      accounts,
      families,
    },
    classes,
    byStop: Object.entries(byStop).map(([stop, spaces]) => ({ stop, spaces })),
    interests: interests.map((row) => ({ topic: row._id, children: row.children })),
    recent,
  });
});

// ---------- Bookings ----------

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

adminRouter.get('/orders', async (req, res) => {
  const status = String(req.query.status || 'all');
  const q = String(req.query.q || '').trim().slice(0, 60);
  if (status !== 'all' && !ORDER_STATUSES.includes(status)) {
    throw new HttpError(400, `status must be all or one of: ${ORDER_STATUSES.join(', ')}`);
  }

  const filter = status === 'all' ? {} : { status };
  if (q) {
    const term = q.replace(/^#/, '');
    filter.$or = [
      { name: new RegExp(escapeRegex(term), 'i') },
      { 'items.title': new RegExp(escapeRegex(term), 'i') },
    ];
    if (/^\d+$/.test(term)) filter.$or.push({ phone: new RegExp(`^${term}`) });
    // A booking reference is the end of the order id.
    if (/^[a-f\d]{3,24}$/i.test(term)) {
      filter.$or.push({ $expr: { $regexMatch: { input: { $toString: '$_id' }, regex: `${term.toLowerCase()}$` } } });
    }
  }

  const orders = await collection('orders').find(filter).sort({ createdAt: -1 }).limit(100).toArray();
  res.json(orders);
});

// Cancelling a confirmed booking puts its spaces back on the classes. The status changes first,
// in one step, so the same booking can never give its spaces back twice.
adminRouter.put('/orders/:id/cancel', async (req, res) => {
  const id = parseObjectId(req.params.id, 'order id');

  const before = await collection('orders').findOneAndUpdate(
    { _id: id, status: { $ne: 'cancelled' } },
    { $set: { status: 'cancelled', cancelledAt: new Date(), cancelledBy: req.user._id, updatedAt: new Date() } },
    { returnDocument: 'before' },
  );
  if (!before) {
    const exists = await collection('orders').findOne({ _id: id }, { projection: { _id: 1 } });
    throw new HttpError(exists ? 409 : 404, exists ? 'This booking is already cancelled' : 'Booking not found');
  }

  let spacesReturned = 0;
  if (COMPLETED_STATUSES.includes(before.status)) {
    await Promise.all(
      before.items.map((item) => collection('lessons').updateOne({ _id: item.lessonId }, { $inc: { space: item.quantity } })),
    );
    spacesReturned = before.items.reduce((sum, item) => sum + item.quantity, 0);
  }

  const order = await collection('orders').findOne({ _id: id });
  res.json({ order, spacesReturned });
});

// ---------- Classes ----------

async function checkTeacher(changes) {
  if (changes.teacherId && !(await collection('teachers').findOne({ _id: changes.teacherId }))) {
    throw new HttpError(400, 'teacherId does not match a teacher');
  }
}

adminRouter.post('/lessons', async (req, res) => {
  const lesson = validateNewLesson(req.body);
  await checkTeacher(lesson);
  const { insertedId } = await collection('lessons').insertOne(lesson);
  res.status(201).json({ _id: insertedId, ...lesson });
});

adminRouter.put('/lessons/:id', async (req, res) => {
  const id = parseObjectId(req.params.id, 'lesson id');
  const changes = validateLessonUpdate(req.body);
  await checkTeacher(changes);
  const lesson = await collection('lessons').findOneAndUpdate({ _id: id }, { $set: changes }, { returnDocument: 'after' });
  if (!lesson) throw new HttpError(404, 'Lesson not found');
  res.json(lesson);
});

// The right paths with the wrong method (e.g. DELETE): 405 and the methods that work.
adminRouter.all('/overview', methodNotAllowed('GET'));
adminRouter.all('/orders', methodNotAllowed('GET'));
adminRouter.all('/orders/:id/cancel', methodNotAllowed('PUT'));
adminRouter.all('/lessons', methodNotAllowed('POST'));
adminRouter.all('/lessons/:id', methodNotAllowed('PUT'));
