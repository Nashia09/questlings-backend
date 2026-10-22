import { config } from './src/config.js';
import { connectToDatabase, closeDatabase } from './src/db.js';
import { createApp } from './src/app.js';

await connectToDatabase();

const server = createApp().listen(config.port, () => {
  console.log(`Questlings API listening on http://localhost:${config.port}`);
});

// Render sends SIGTERM when it restarts the service: finish open requests, then disconnect.
process.on('SIGTERM', () => {
  server.close(async () => {
    await closeDatabase();
    process.exit(0);
  });
});
