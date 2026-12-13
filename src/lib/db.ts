/**
 * Dispatch Desk storage (server only).
 *
 * With MONGODB_URI set, everything is saved in MongoDB (see onlineDb.ts).
 * Without it, everything is saved in ONE file: `.data/db.json` in the project folder
 * (change the folder with the DISPATCH_DATA_DIR environment variable).
 * Every create, update and delete also adds a line to the activity log,
 * so you can always see what changed, when, and why.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { COLLECTIONS, type CollectionName } from './collections';
import { changeOnline, findOnline, getOnline, listActivityOnline, usesOnlineDb } from './onlineDb';
import { schemaProblems } from './schema';

export { COLLECTIONS, isCollectionName, type CollectionName } from './collections';

/** Any saved record. The app sets `id`, `createdAt` and `updatedAt`; everything else is the record's own fields. */
export interface DbRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  [field: string]: unknown;
}

export type RecordFields = Record<string, unknown>;

export interface FieldChange {
  field: string;
  from: unknown;
  to: unknown;
}

export interface ActivityEntry {
  id: string;
  /** UTC time of the change (ISO 8601). */
  at: string;
  action: 'created' | 'updated' | 'deleted';
  collection: CollectionName;
  recordId: string;
  /** A readable name for the record, e.g. the carrier name or load number. */
  recordLabel: string;
  changes: FieldChange[];
  reason: string | null;
}

interface Database {
  version: 1;
  records: Record<CollectionName, DbRecord[]>;
  activity: ActivityEntry[];
}

/** Fields the app controls. They are ignored if someone tries to set them. */
const SYSTEM_FIELDS = new Set(['id', 'createdAt', 'updatedAt']);

/** Thrown when a record id does not exist. */
export class RecordNotFoundError extends Error {
  constructor(collection: CollectionName, id: string) {
    super(`No record with id "${id}" in ${collection}.`);
    this.name = 'RecordNotFoundError';
  }
}

/** Thrown when the data does not fit the schema (schema.ts). Nothing is saved then. */
export class InvalidRecordError extends Error {
  constructor(collection: CollectionName, problems: string[]) {
    super(`This cannot be saved in ${collection}: ${problems.join(', ')}.`);
    this.name = 'InvalidRecordError';
  }
}

function checkFields(collection: CollectionName, fields: RecordFields): void {
  const problems = schemaProblems(collection, fields);
  if (problems.length) throw new InvalidRecordError(collection, problems);
}

// ---------------------------------------------------------------------------
// File reading and writing
// ---------------------------------------------------------------------------

function getDataDir(): string {
  return process.env.DISPATCH_DATA_DIR || path.join(process.cwd(), '.data');
}

function getDbFile(): string {
  return path.join(getDataDir(), 'db.json');
}

function emptyDatabase(): Database {
  const records = Object.fromEntries(
    COLLECTIONS.map((name) => [name, [] as DbRecord[]])
  ) as Record<CollectionName, DbRecord[]>;
  return { version: 1, records, activity: [] };
}

async function readDatabase(): Promise<Database> {
  let raw: string;
  try {
    raw = await fs.readFile(getDbFile(), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyDatabase();
    throw error;
  }

  // If the file is damaged we stop instead of overwriting it, so no data is lost.
  let parsed: Database;
  try {
    parsed = JSON.parse(raw) as Database;
  } catch {
    throw new Error(
      `The data file ${getDbFile()} is damaged and could not be read. Restore it from a backup before continuing.`
    );
  }

  // Add any collection that was introduced after the file was first created.
  const db = emptyDatabase();
  for (const name of COLLECTIONS) {
    db.records[name] = parsed.records?.[name] ?? [];
  }
  db.activity = parsed.activity ?? [];
  return db;
}

async function writeDatabase(db: Database): Promise<void> {
  const file = getDbFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  // Write to a temporary file first, then swap it in, so a crash never leaves half a file.
  const tempFile = `${file}.tmp`;
  await fs.writeFile(tempFile, JSON.stringify(db, null, 2), 'utf8');
  await swapIn(tempFile, file);
}

/**
 * Windows refuses the swap while anything (another request, a virus scanner) has the old file
 * open for a moment. Wait and try again, for up to about 3 seconds, instead of losing the save.
 */
async function swapIn(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fs.rename(from, to);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? '';
      if (attempt >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(code)) throw error;
      await new Promise((resolve) => setTimeout(resolve, Math.min(200, 10 * attempt)));
    }
  }
}

// Changes to the file run one after another, never at the same time, so two saves cannot overwrite each other.
let queue: Promise<unknown> = Promise.resolve();

/** `id` is the record that is changed, or null for a new one. */
async function change<T>(collection: CollectionName, id: string | null, work: (db: Database) => T): Promise<T> {
  if (usesOnlineDb()) {
    // MongoDB handles saves at the same time by itself.
    return changeOnline<DbRecord, ActivityEntry, T>(collection, id, (records, activity) => {
      const db = emptyDatabase();
      db.records[collection] = records;
      db.activity = activity;
      return work(db);
    });
  }
  const run = async () => {
    const db = await readDatabase();
    const result = work(db);
    await writeDatabase(db);
    return result;
  };
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function nowUtc(): string {
  return new Date().toISOString();
}

function withoutSystemFields(fields: RecordFields): RecordFields {
  return Object.fromEntries(
    Object.entries(fields).filter(([key]) => !SYSTEM_FIELDS.has(key))
  );
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Picks a readable name for a record so the activity log is easy to read. */
export function labelFor(record: RecordFields & { id?: string }): string {
  for (const key of ['name', 'companyName', 'brokerLoadNumber', 'invoiceNumber', 'title', 'loadNumber', 'unitNumber']) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return record.id ?? 'Unnamed record';
}

function cleanReason(reason?: string | null): string | null {
  const trimmed = reason?.trim();
  return trimmed ? trimmed : null;
}

function logActivity(
  db: Database,
  entry: Omit<ActivityEntry, 'id' | 'at'>
): void {
  db.activity.push({ id: randomUUID(), at: nowUtc(), ...entry });
}

// ---------------------------------------------------------------------------
// Public functions used by the API routes
// ---------------------------------------------------------------------------

/** Records, oldest first. `where` keeps only the ones with exactly these values, e.g. {carrierId: "…"}. */
export async function listRecords(collection: CollectionName, where: Record<string, string | null> = {}): Promise<DbRecord[]> {
  if (usesOnlineDb()) return findOnline<DbRecord>(collection, where);
  const db = await readDatabase();
  return db.records[collection].filter((r) => Object.entries(where).every(([field, value]) => (r[field] ?? null) === value));
}

export async function getRecord(collection: CollectionName, id: string): Promise<DbRecord> {
  const record = usesOnlineDb()
    ? await getOnline<DbRecord>(collection, id)
    : (await readDatabase()).records[collection].find((r) => r.id === id);
  if (!record) throw new RecordNotFoundError(collection, id);
  return record;
}

export async function createRecord(
  collection: CollectionName,
  fields: RecordFields,
  reason?: string | null
): Promise<DbRecord> {
  checkFields(collection, fields);
  return change(collection, null, (db) => {
    const at = nowUtc();
    const record: DbRecord = {
      ...withoutSystemFields(fields),
      id: randomUUID(),
      createdAt: at,
      updatedAt: at,
    };
    db.records[collection].push(record);
    logActivity(db, {
      action: 'created',
      collection,
      recordId: record.id,
      recordLabel: labelFor(record),
      changes: Object.entries(withoutSystemFields(fields)).map(([field, to]) => ({
        field,
        from: null,
        to,
      })),
      reason: cleanReason(reason),
    });
    return record;
  });
}

/** Updates only the fields you send. Fields set to `null` are cleared. Nothing is logged if nothing changed. */
export async function updateRecord(
  collection: CollectionName,
  id: string,
  fields: RecordFields,
  reason?: string | null,
  /** `quiet` is only for autosaving a call while it is going on: the finished call is what goes in the log. */
  options: { quiet?: boolean } = {}
): Promise<DbRecord> {
  checkFields(collection, fields);
  return change(collection, id, (db) => {
    const list = db.records[collection];
    const index = list.findIndex((r) => r.id === id);
    if (index === -1) throw new RecordNotFoundError(collection, id);

    const before = list[index];
    const changes: FieldChange[] = [];
    for (const [field, to] of Object.entries(withoutSystemFields(fields))) {
      const from = before[field] ?? null;
      if (!sameValue(from, to)) changes.push({ field, from, to });
    }
    if (changes.length === 0) return before;

    const after: DbRecord = {
      ...before,
      ...withoutSystemFields(fields),
      updatedAt: nowUtc(),
    };
    list[index] = after;
    if (options.quiet) return after;
    logActivity(db, {
      action: 'updated',
      collection,
      recordId: id,
      recordLabel: labelFor(after),
      changes,
      reason: cleanReason(reason),
    });
    return after;
  });
}

export function deleteRecord(
  collection: CollectionName,
  id: string,
  reason?: string | null
): Promise<DbRecord> {
  return change(collection, id, (db) => {
    const list = db.records[collection];
    const index = list.findIndex((r) => r.id === id);
    if (index === -1) throw new RecordNotFoundError(collection, id);

    const [removed] = list.splice(index, 1);
    // The full deleted record is kept in the activity log, so it can be recovered.
    logActivity(db, {
      action: 'deleted',
      collection,
      recordId: id,
      recordLabel: labelFor(removed),
      changes: Object.entries(withoutSystemFields(removed)).map(([field, from]) => ({
        field,
        from,
        to: null,
      })),
      reason: cleanReason(reason),
    });
    return removed;
  });
}

/** Activity log, newest first. Filter by collection and/or record. */
export async function listActivity(filter: {
  collection?: CollectionName;
  recordId?: string;
  limit?: number;
} = {}): Promise<ActivityEntry[]> {
  const limit = filter.limit ?? 200;
  if (usesOnlineDb()) return listActivityOnline<ActivityEntry>({ ...filter, limit });
  const db = await readDatabase();
  return db.activity
    .filter((entry) => !filter.collection || entry.collection === filter.collection)
    .filter((entry) => !filter.recordId || entry.recordId === filter.recordId)
    .reverse()
    .slice(0, limit);
}
