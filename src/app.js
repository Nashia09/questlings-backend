import express from 'express';
import { config } from './config.js';
import { logger } from './middleware/logger.js';
import { cors } from './middleware/cors.js';
import { images } from './middleware/images.js';
import { optionalAuth } from './middleware/auth.js';
import { notFound, errorHandler, methodNotAllowed } from './middleware/errors.js';
import { lessonsRouter } from './routes/lessons.js';
import { teachersRouter } from './routes/teachers.js';
import { ordersRouter } from './routes/orders.js';
import { enrolmentRouter } from './routes/enrolment.js';
import { authRouter } from './routes/auth.js';
import { paymentsRouter } from './routes/payments.js';
import { accountRouter } from './routes/account.js';
import { assistantRouter } from './routes/assistant.js';
import { adminRouter } from './routes/admin.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Render puts one proxy in front of the app; trusting it makes req.ip the visitor's address
  // (the assistant's rate limit counts per visitor).
  app.set('trust proxy', 1);

  // Middleware runs top to bottom for every request.
  app.use(logger);
  app.use(cors(config.allowedOrigins));
  app.use(express.json({ limit: '20kb' }));
  app.use(optionalAuth); // sets req.user when a valid login token is sent

  app.get('/', (req, res) => {
    res.json({
      name: 'Questlings API',
      routes: [
        'GET /lessons?search=&teacherId=&world=',
        'GET /lessons/:id',
        'GET /lessons/:id/sessions',
        'GET /lessons/:id/related',
        'PUT /lessons/:id',
        'GET /teachers',
        'POST /orders',
        'PUT /orders/:id',
        'GET /enrolment/:lessonid',
        'POST /auth/register',
        'POST /auth/login',
        'GET /auth/me',
        'GET /account/orders',
        'POST /account/orders/claim',
        'PUT /account/profile',
        'GET /account/streak',
        'GET /account/recommendations',
        'POST /payments/checkout',
        'GET /payments/verify?session_id=',
        'GET /admin/overview (admin)',
        'GET /admin/orders?status=&q= (admin)',
        'PUT /admin/orders/:id/cancel (admin)',
        'POST /admin/lessons (admin)',
        'PUT /admin/lessons/:id (admin)',
        'GET /assistant',
        'POST /assistant',
        'GET /images/:file',
      ],
    });
  });

  app.all('/', methodNotAllowed('GET'));

  app.use('/images', images);
  app.use('/lessons', lessonsRouter);
  app.use('/teachers', teachersRouter);
  app.use('/orders', ordersRouter);
  app.use('/enrolment', enrolmentRouter);
  app.use('/auth', authRouter);
  app.use('/account', accountRouter);
  app.use('/payments', paymentsRouter);
  app.use('/assistant', assistantRouter);
  app.use('/admin', adminRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
