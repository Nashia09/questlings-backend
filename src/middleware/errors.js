import { HttpError } from '../errors.js';

// Any request that did not match a route.
export function notFound(req, res) {
  res.status(404).json({ error: `No route for ${req.method} ${req.path}` });
}

// Express sends thrown errors (including from async routes) here.
// It recognises an error handler by its four parameters, so `next` stays even though it is unused.
export function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The request body is not valid JSON' });
  }

  const status = err.status ?? 500;
  // HttpErrors are thrown on purpose with a message meant for the user (even 502/503).
  // Anything else at 500+ is an unexpected crash: log it, and keep the details private.
  const expected = err instanceof HttpError || status < 500;
  if (!expected) console.error(err);

  res.status(status).json({
    error: expected ? err.message : 'Something went wrong on the server',
    ...(err.details && { details: err.details }),
  });
}
