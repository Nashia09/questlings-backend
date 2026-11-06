// A small in-memory rate limiter: at most `max` requests per visitor in each `windowMs`.
// Protects the assistant (and the Claude API bill) from runaway loops or abuse.
// It resets when the server restarts, which is fine for one small server.
export function rateLimit({ windowMs, max, message = 'Too many requests. Please wait a moment and try again.' }) {
  const hits = new Map(); // ip → timestamps of recent requests

  return (req, res, next) => {
    const now = Date.now();
    const recent = (hits.get(req.ip) || []).filter((time) => now - time < windowMs);
    if (recent.length >= max) {
      res.set('Retry-After', String(Math.ceil((recent[0] + windowMs - now) / 1000)));
      return res.status(429).json({ error: message });
    }
    recent.push(now);
    hits.set(req.ip, recent);

    // Forget visitors who have gone quiet, so the map doesn't grow forever.
    if (hits.size > 5000) {
      for (const [ip, times] of hits) if (now - times.at(-1) >= windowMs) hits.delete(ip);
    }
    next();
  };
}
