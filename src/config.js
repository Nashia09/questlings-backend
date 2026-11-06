// Locally, settings come from the .env file. On Render they are set in the dashboard,
// so a missing .env file is fine.
try {
  process.loadEnvFile();
} catch {
  // No .env file: use the real environment variables.
}

export const config = {
  port: Number(process.env.PORT) || 3000,
  mongoUri: process.env.MONGODB_URI,
  dbName: process.env.DB_NAME || 'questlings',
  // Sites allowed to call the API from a browser, e.g. https://yourname.github.io
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '*').split(',').map((origin) => origin.trim()),
  // Secret used to sign login tokens.
  authSecret: process.env.AUTH_SECRET,
  // Stripe test-mode secret key. Payments are switched off while this is empty.
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
  // Claude API key for the assistant. Without it the assistant still works, using built-in rules.
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  anthropicModel: process.env.ANTHROPIC_MODEL || 'claude-opus-5-5',
};

if (!config.mongoUri) {
  throw new Error('MONGODB_URI is not set. Copy .env.example to .env and add your Atlas connection string.');
}

if (!config.authSecret || config.authSecret.length < 32) {
  throw new Error('AUTH_SECRET is missing or too short. Add a long random string to .env (see .env.example).');
}
