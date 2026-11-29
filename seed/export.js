import { mkdir, writeFile } from 'node:fs/promises';
import { BSON } from 'mongodb';
import { connectToDatabase, closeDatabase } from '../src/db.js';

const OUT = new URL('../exports/', import.meta.url);

const db = await connectToDatabase();
try {
  await mkdir(OUT, { recursive: true });
  const collections = (await db.listCollections().toArray()).map((info) => info.name).sort();
  for (const name of collections) {
    const docs = await db.collection(name).find().toArray();
    await writeFile(new URL(`${name}.json`, OUT), BSON.EJSON.stringify(docs, null, 2, { relaxed: true }) + '\n');
    console.log(`exports/${name}.json  ${docs.length} document${docs.length === 1 ? '' : 's'}`);
  }
} finally {
  await closeDatabase();
}
