import express from 'express';
import { config } from './config.js';
import { logger } from './middleware/logger.js';
import { cors } from './middleware/cors.js';
import { images } from './middleware/images.js';
import { notFound, errorHandler } from './middleware/errors.js';
import { lessonsRouter } from './routes/lessons.js';
import { teachersRouter } from './routes/teachers.js';
import { ordersRouter } from './routes/orders.js';
import { enrolmentRouter } from './routes/enrolment.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  // Middleware runs top to bottom for every request.
  app.use(logger);
  app.use(cors(config.allowedOrigins));
  app.use(express.json({ limit: '20kb' }));

  app.get('/', (req, res) => {
    res.json({
      name: 'Questlings API',
      routes: [
        'GET /lessons?search=&teacherId=&world=',
        'GET /lessons/:id',
        'PUT /lessons/:id',
        'GET /teachers',
        'POST /orders',
        'PUT /orders/:id',
        'GET /enrolment/:lessonid',
        'GET /images/:file',
      ],
    });
  });

  app.use('/images', images);
  app.use('/lessons', lessonsRouter);
  app.use('/teachers', teachersRouter);
  app.use('/orders', ordersRouter);
  app.use('/enrolment', enrolmentRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
