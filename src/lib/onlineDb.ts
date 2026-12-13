/**
 * Online storage in MongoDB (server only), used when MONGODB_URI is set.
 * Every kind of record has its own collection with the rules and indexes of schema.ts. The change log is in
 * "activity" and uploaded files are in "files".
 */
import { createHash } from 'node:crypto';
import { GridFSBucket, MongoClient, type Db } from 'mongodb';
import { COLLECTIONS } from './collections';
import { INDEXES, mongoValidator } from './schema';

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
type Meta = { _id: string; version: string };

const META = 'meta';
const ALREADY_EXISTS = 48;
const NOT_ALLOWED = [13, 8000];

const RULES = COLLECTIONS.map((name) => ({ name, validator: mongoValidator(name) }));
/** Changes by itself whenever schema.ts changes, so the database is brought up to date once. */
const SCHEMA_VERSION = createHash('sha256').update(JSON.stringify([RULES, INDEXES])).digest('hex').slice(0, 16);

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

/** Makes the collections, or brings their rules and indexes up to date after schema.ts changed. Saved records are never touched. */
async function setUp(db: Db): Promise<void> {
  const meta = db.collection<Meta>(META);
  if ((await meta.findOne({ _id: 'schema' }))?.version === SCHEMA_VERSION) return;

  await Promise.all([
    ...RULES.map(async ({ name, validator }) => {
      // "moderate": an older record that does not fit the rules yet can still be changed.
      const rules = { validator, validationLevel: 'moderate', validationAction: 'error' } as const;
      try {
        await db.createCollection(name, rules);
      } catch (error) {
        if ((error as { code?: number }).code !== ALREADY_EXISTS) throw error;
        await db.command({ collMod: name, ...rules }).catch((e) => {
          // This database user may not change rules. The app still checks every save itself.
          if (!NOT_ALLOWED.includes(e?.code)) throw e;
          console.warn(`The rules of "${name}" were not updated: the database user is not allowed to.`);
        });
      }
    }),
    db.createCollection('activity').catch((error) => {
      if (error?.code !== ALREADY_EXISTS) throw error;
    }),
  ]);
  await Promise.all(Object.entries(INDEXES).map(([name, keys]) => db.collection(name).createIndexes(keys.map((key) => ({ key })))));
  await meta.updateOne({ _id: 'schema' }, { $set: { version: SCHEMA_VERSION } }, { upsert: true });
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

/** Oldest first, like the local file. */
export async function findOnline<T extends Saved>(name: string, where: Record<string, string | null>): Promise<T[]> {
  const { db } = await connect();
  const docs = await db.collection<Doc>(name).find(where).toArray();
  return docs.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).map((doc) => fromDoc<T>(doc));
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
 * Runs `work` on one record (or on nothing, for a new one) and saves what it changed together with the new
 * activity lines: either all of it is saved or none. If someone else changes the same record at the same
 * moment, MongoDB stops one of the two and it starts again with the newest data, so nothing is overwritten.
 */
export async function changeOnline<R extends Saved, A extends Saved, T>(
  name: string,
  id: string | null,
  work: (records: R[], activity: A[]) => T
): Promise<T> {
  const { client, db } = await connect();
  return client.withSession((session) =>
    session.withTransaction(async () => {
      const found = id ? await db.collection<Doc>(name).findOne({ _id: id }, { session }) : null;
      const records = found ? [fromDoc<R>(found)] : [];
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
