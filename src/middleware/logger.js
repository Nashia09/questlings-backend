// Fields that must never be printed to the server console.
const HIDDEN_FIELDS = ['password', 'phone', 'token'];

function describeBody(body) {
  if (!body || typeof body !== 'object' || Object.keys(body).length === 0) return '';
  const safe = { ...body };
  for (const field of HIDDEN_FIELDS) {
    if (field in safe) safe[field] = '***';
  }
  const text = JSON.stringify(safe);
  return ` ${text.length > 200 ? `${text.slice(0, 200)}…` : text}`;
}

// Logs every request once its response has been sent, for example:
// [2026-10-22T10:15:03.120Z] PUT /lessons/6717… → 200 (12 ms) {"space":3}
// [2026-10-22T10:15:04.002Z] GET /lesson → 404 (1 ms) [unknown route]
// Other middleware can add a note through res.locals.logNote (404s and 405s do).
export function logger(req, res, next) {
  const started = Date.now();
  res.on('finish', () => {
    const time = new Date().toISOString();
    const duration = Date.now() - started;
    console.log(
      `[${time}] ${req.method} ${req.originalUrl} → ${res.statusCode} (${duration} ms)${describeBody(req.body)}` +
        (res.locals.logNote ? ` [${res.locals.logNote}]` : ''),
    );
  });
  next();
}
