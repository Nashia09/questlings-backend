import { Router } from 'express';
import { collection } from '../db.js';
import { HttpError } from '../errors.js';
import { parseObjectId, validateOrder, validateOrderStatus } from '../validation.js';
import { methodNotAllowed } from '../middleware/errors.js';

export const ordersRouter = Router();

ordersRouter.post('/', async (req, res) => {
  const { name, phone, items } = validateOrder(req.body);

  const lessonIds = items.map((item) => item.lessonId);
  const lessons = await collection('lessons').find({ _id: { $in: lessonIds } }).toArray();
  const lessonsById = new Map(lessons.map((lesson) => [lesson._id.toString(), lesson]));

  const orderItems = items.map(({ lessonId, quantity }) => {
    const lesson = lessonsById.get(lessonId.toString());
    if (!lesson) throw new HttpError(404, `Lesson ${lessonId} no longer exists`);
    if (quantity > lesson.space) {
      const message = lesson.space === 0
        ? `${lesson.title} is fully booked`
        : `Only ${lesson.space} ${lesson.space === 1 ? 'space' : 'spaces'} left in ${lesson.title}`;
      throw new HttpError(409, message);
    }
    return { lessonId, title: lesson.title, price: lesson.price, quantity };
  });

  const total = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const order = {
    name,
    phone,
    items: orderItems,
    total: Math.round(total * 100) / 100,
    status: 'pending',
    paymentStatus: 'unpaid',
    userId: req.user ? req.user._id : null,
    createdAt: new Date(),
  };

  const { insertedId } = await collection('orders').insertOne(order);
  res.status(201).json({ _id: insertedId, ...order });
});

ordersRouter.put('/:id', async (req, res) => {
  const id = parseObjectId(req.params.id, 'order id');
  const status = validateOrderStatus(req.body);

  const order = await collection('orders').findOneAndUpdate(
    { _id: id },
    { $set: { status, updatedAt: new Date() } },
    { returnDocument: 'after' },
  );
  if (!order) throw new HttpError(404, 'Order not found');
  res.json(order);
});

ordersRouter.all('/', methodNotAllowed('POST'));
ordersRouter.all('/:id', methodNotAllowed('PUT'));
