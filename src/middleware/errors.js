import { HttpError } from '../errors.js';

// Any request that did not match a route: a JSON 404 (never Express's default HTML page),
// with a pointer to the route list. The note shows up in the logger's line for this request.
export function notFound(req, res) {
  res.locals.logNote = 'unknown route';
  res.status(404).json({
    error: `No route for ${req.method} ${req.path}`,
    hint: 'GET / lists every route this API has',
  });
}

// The path exists but not with this method, e.g. DELETE /lessons: 405, with an Allow header
// listing the methods that do work (as the HTTP standard asks). Each router ends with
// router.all(path, methodNotAllowed('GET', 'PUT')) for its paths, so this only runs when
// none of that path's real handlers matched.
export function methodNotAllowed(...allowed) {
  return (req, res) => {
    res.locals.logNote = 'method not allowed';
    res.set('Allow', allowed.join(', '));
    res.status(405).json({
      error: `${req.method} is not allowed on ${req.originalUrl.split('?')[0]}`,
      allowed,
    });
  };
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
