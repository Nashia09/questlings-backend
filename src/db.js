import { MongoClient } from 'mongodb';
import { config } from './config.js';

const client = new MongoClient(config.mongoUri);
let db;

export async function connectToDatabase() {
  await client.connect();
  db = client.db(config.dbName);
  console.log(`Connected to MongoDB database "${config.dbName}"`);
  return db;
}

export function collection(name) {
  if (!db) throw new Error('Call connectToDatabase() before using a collection');
  return db.collection(name);
}

export async function closeDatabase() {
  await client.close();
}
