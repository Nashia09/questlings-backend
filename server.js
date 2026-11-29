import { config } from './src/config.js';
import { connectToDatabase, closeDatabase } from './src/db.js';
import { createApp } from './src/app.js';

await connectToDatabase();

const server = createApp().listen(config.port, (error) => {
  if (error) {
    console.error(`Could not start on port ${config.port}: ${error.message}`);
    if (error.code === 'EADDRINUSE') {
      console.error('Another server is already using that port. Stop it, or set a different PORT in .env.');
    }
    process.exit(1);
  }
  console.log(`Questlings API listening on http://localhost:${config.port}`);
});

process.on('SIGTERM', () => {
  server.close(async () => {
    await closeDatabase();
    process.exit(0);
  });
});
