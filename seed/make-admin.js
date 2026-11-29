import { connectToDatabase, closeDatabase } from '../src/db.js';

const email = String(process.argv[2] || '').trim().toLowerCase();
if (!email) {
  console.error('Usage: npm run make-admin -- someone@example.com');
  process.exit(1);
}

const db = await connectToDatabase();
try {
  const { matchedCount } = await db.collection('users').updateOne({ email }, { $set: { role: 'admin' } });
  if (!matchedCount) {
    console.error(`No account with the email ${email}. Create it on the website first.`);
    process.exitCode = 1;
  } else {
    console.log(`${email} is now an admin. Reload the site to see the Admin page.`);
  }
} finally {
  await closeDatabase();
}
