/**
 * Online storage in MongoDB (server only), used when MONGODB_URI is set.
 * Every record is its own document, the activity log has its own collection, and uploaded files are in "files".
 */
import { GridFSBucket, MongoClient, type ClientSession, type Db } from 'mongodb';
import { COLLECTIONS } from './collections';

/** true = use MongoDB. Stops with a clear message on Vercel when it is not set, because nothing can be saved there. */
export function usesOnlineDb(): boolean {
  if (process.env.DISPATCH_DATA_DIR) return false; // a chosen folder always wins (the tests use this)
  if (process.env.MONGODB_URI) return true;
  // VERCEL is missing when the project hides its system variables; the folder is always the same there.
  if (process.env.VERCEL || process.cwd().startsWith('/var/task')) {
    throw new Error('no database is connected. In Vercel, open Settings, Environment Variables, add MONGODB_URI, then redeploy.');
  }
  return false;
}

interface Saved {
  id: string;
}
type Doc = { _id: string } & Record<string, unknown>;
type Lock = { _id: string; saves: number };

const LOCK = 'lock';
const ALREADY_EXISTS = 48;

interface Connection {
  client: MongoClient;
  db: Db;
}
// Kept on globalThis so that reloading the code during development does not open new connections each time.
const shared = globalThis as { dispatchMongo?: Promise<Connection> };

function connect(): Promise<Connection> {
  shared.dispatchMongo ??= (async () => {
    const client = new MongoClient(process.env.MONGODB_URI ?? '', {
      maxPoolSize: 5,
      maxIdleTimeMS: 30000,
      serverSelectionTimeoutMS: 10000,
      writeConcern: { w: 'majority' }, // a save only counts once most servers have it
      ignoreUndefined: true,
    });
    try {
      await client.connect();
      const db = client.db(process.env.MONGODB_DB || 'dispatch_desk');
      await setUp(db);
      return { client, db };
    } catch (error) {
      await client.close().catch(() => undefined);
      throw readable(error);
    }
  })().catch((error) => {
    shared.dispatchMongo = undefined; // try again on the next request
    throw error;
  });
  return shared.dispatchMongo;
}

/** Makes the collections and indexes the first time. The lock is made last, so finding it means all is ready. */
async function setUp(db: Db): Promise<void> {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  const missing = [...COLLECTIONS, 'activity', LOCK].filter((name) => !existing.has(name));
  if (missing.length === 0 && (await db.collection<Lock>(LOCK).findOne({ _id: LOCK }))) return;
  await Promise.all(
    missing.map((name) =>
      db.createCollection(name).catch((error) => {
        if (error?.code !== ALREADY_EXISTS) throw error;
      })
    )
  );
  await db.collection('activity').createIndexes([{ key: { recordId: 1, at: -1 } }, { key: { at: -1 } }]);
  await db.collection<Lock>(LOCK).updateOne({ _id: LOCK }, { $setOnInsert: { saves: 0 } }, { upsert: true });
}

/** Says what to do for the two usual setup mistakes. */
function readable(error: unknown): unknown {
  const { name, code } = (error ?? {}) as { name?: string; code?: number };
  if (name === 'MongoServerSelectionError') {
    return new Error('MongoDB did not answer. In MongoDB Atlas, open Network Access and allow access from anywhere (0.0.0.0/0).', { cause: error });
  }
  if (code === 8000 || code === 18) {
    return new Error('MongoDB refused the user name or password in MONGODB_URI.', { cause: error });
  }
  return error;
}

const toDoc = (item: Saved): Doc => ({ ...(JSON.parse(JSON.stringify(item)) as object), _id: item.id });

function fromDoc<T>(doc: Doc): T {
  const item: Partial<Doc> = { ...doc };
  delete item._id;
  return item as T;
}

async function readAll<T extends Saved>(db: Db, name: string, session?: ClientSession): Promise<T[]> {
  const docs = await db.collection<Doc>(name).find({}, { session }).toArray();
  // Oldest first, like the local file.
  return docs
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    .map((doc) => fromDoc<T>(doc));
}

export async function listOnline<T extends Saved>(name: string): Promise<T[]> {
  const { db } = await connect();
  return readAll<T>(db, name);
}

export async function getOnline<T extends Saved>(name: string, id: string): Promise<T | null> {
  const { db } = await connect();
  const doc = await db.collection<Doc>(name).findOne({ _id: id });
  return doc ? fromDoc<T>(doc) : null;
}

/** Newest first. */
export async function listActivityOnline<T>(
  filter: { collection?: string; recordId?: string; limit: number }
): Promise<T[]> {
  const { db } = await connect();
  const where: Record<string, string> = {};
  if (filter.collection) where.collection = filter.collection;
  if (filter.recordId) where.recordId = filter.recordId;
  const docs = await db.collection<Doc>('activity').find(where).sort({ at: -1 }).limit(filter.limit).toArray();
  return docs.map((doc) => fromDoc<T>(doc));
}

/**
 * Runs `work` on one collection and saves only what it changed, together with the new activity lines:
 * either all of it is saved or none. Every save takes the same lock first, so two saves at the same
 * time (also from two servers) wait for each other instead of overwriting each other.
 */
export async function changeOnline<R extends Saved, A extends Saved, T>(
  name: string,
  work: (records: R[], activity: A[]) => T
): Promise<T> {
  const { client, db } = await connect();
  return client.withSession((session) =>
    session.withTransaction(async () => {
      await db.collection<Lock>(LOCK).updateOne({ _id: LOCK }, { $inc: { saves: 1 } }, { session });
      const records = await readAll<R>(db, name, session);
      const before = new Map(records.map((record) => [record.id, JSON.stringify(record)]));
      const activity: A[] = [];

      const result = work(records, activity);

      const target = db.collection<Doc>(name);
      for (const record of records) {
        if (before.get(record.id) !== JSON.stringify(record)) {
          await target.replaceOne({ _id: record.id }, toDoc(record), { upsert: true, session });
        }
        before.delete(record.id);
      }
      // Whatever is left was removed by `work`.
      for (const id of before.keys()) await target.deleteOne({ _id: id }, { session });
      if (activity.length > 0) await db.collection<Doc>('activity').insertMany(activity.map(toDoc), { session });
      return result;
    })
  );
}

// ---------------------------------------------------------------------------
// Uploaded files (GridFS splits them up, so they can be bigger than one document)
// ---------------------------------------------------------------------------

async function bucket(): Promise<GridFSBucket> {
  return new GridFSBucket((await connect()).db, { bucketName: 'files' });
}

export async function saveFileOnline(name: string, bytes: Uint8Array): Promise<void> {
  const upload = (await bucket()).openUploadStream(name);
  await new Promise<void>((resolve, reject) => {
    upload.once('finish', () => resolve());
    upload.once('error', reject);
    upload.end(Buffer.from(bytes));
  });
}

export async function readFileOnline(name: string): Promise<Buffer | null> {
  const files = await bucket();
  const [file] = await files.find({ filename: name }).toArray();
  if (!file) return null;
  const parts: Buffer[] = [];
  for await (const part of files.openDownloadStream(file._id)) parts.push(part as Buffer);
  return Buffer.concat(parts);
}

export async function deleteFileOnline(name: string): Promise<void> {
  const files = await bucket();
  for (const file of await files.find({ filename: name }).toArray()) await files.delete(file._id);
}
