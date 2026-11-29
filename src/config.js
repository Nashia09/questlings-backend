try {
  process.loadEnvFile();
} catch {}

export const config = {
  port: Number(process.env.PORT) || 3000,
  mongoUri: process.env.MONGODB_URI,
  dbName: process.env.DB_NAME || 'questlings',
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '*').split(',').map((origin) => origin.trim()),
  authSecret: process.env.AUTH_SECRET,
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  anthropicModel: process.env.ANTHROPIC_MODEL || 'claude-opus-5-5',
};

if (!config.mongoUri) {
  throw new Error('MONGODB_URI is not set. Copy .env.example to .env and add your Atlas connection string.');
}

if (!config.authSecret || config.authSecret.length < 32) {
  throw new Error('AUTH_SECRET is missing or too short. Add a long random string to .env (see .env.example).');
}
