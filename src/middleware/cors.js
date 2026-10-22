// Lets the Vue app on GitHub Pages call this API, which lives on a different domain (Render).
export function cors(allowedOrigins) {
  const allowAny = allowedOrigins.includes('*');

  return (req, res, next) => {
    const origin = req.headers.origin;
    if (allowAny) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    } else if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    // Browsers send an OPTIONS "preflight" before PUT/POST with JSON. Answer it straight away.
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  };
}
