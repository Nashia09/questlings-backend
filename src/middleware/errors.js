import { HttpError } from '../errors.js';

export function notFound(req, res) {
  res.locals.logNote = 'unknown route';
  res.status(404).json({
    error: `No route for ${req.method} ${req.path}`,
    hint: 'GET / lists every route this API has',
  });
}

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

export function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The request body is not valid JSON' });
  }

  const status = err.status ?? 500;
  const expected = err instanceof HttpError || status < 500;
  if (!expected) console.error(err);

  res.status(status).json({
    error: expected ? err.message : 'Something went wrong on the server',
    ...(err.details && { details: err.details }),
  });
}
