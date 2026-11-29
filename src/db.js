import dns from 'node:dns';
import { MongoClient } from 'mongodb';
import { config } from './config.js';

// Atlas addresses (mongodb+srv://) are looked up with a DNS "SRV" query. Some home networks
// answer those badly ("querySrv EBADRESP"); DNS_SERVERS=1.1.1.1,8.8.8.8 uses public DNS instead.
if (process.env.DNS_SERVERS) dns.setServers(process.env.DNS_SERVERS.split(',').map((server) => server.trim()));

const client = new MongoClient(config.mongoUri);
let db;

export async function connectToDatabase() {
  await client.connect();
  db = client.db(config.dbName);
  await ensureIndexes();
  console.log(`Connected to MongoDB database "${config.dbName}"`);
  return db;
}

// Indexes make lookups fast; the unique one stops two accounts sharing an email.
// createIndex does nothing if the index already exists, so this is safe on every start.
async function ensureIndexes() {
  await Promise.all([
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('orders').createIndex({ 'items.lessonId': 1, status: 1 }),
    db.collection('orders').createIndex({ userId: 1, createdAt: -1 }),
    db.collection('sessions').createIndex({ lessonId: 1, number: 1 }),
  ]);
}

export function collection(name) {
  if (!db) throw new Error('Call connectToDatabase() before using a collection');
  return db.collection(name);
}

export async function closeDatabase() {
  await client.close();
}
