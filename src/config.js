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
};

if (!config.mongoUri) {
  throw new Error('MONGODB_URI is not set. Copy .env.example to .env and add your Atlas connection string.');
}
