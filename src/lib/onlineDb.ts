/**
 * Online storage (server only), used when a Postgres database is connected.
 * Hosts like Vercel cannot keep files in the app's folder, so there the data and the uploaded files live here.
 * On your own computer nothing is connected, and everything stays in the .data folder.
 */
import type { Pool } from 'pg';

const databaseUrl = (): string => process.env.DATABASE_URL || process.env.POSTGRES_URL || '';

/** true = use the online database. Stops with a clear message on Vercel when none is connected. */
export function usesOnlineDb(): boolean {
  if (databaseUrl()) return true;
  // VERCEL is missing when the project hides its system variables; the folder is always the same there.
  if (process.env.VERCEL || process.cwd().startsWith('/var/task')) {
    throw new Error('no online database is connected. In Vercel, open Storage, add a Neon (Postgres) database to this project, then redeploy.');
  }
  return false;
}

let ready: Promise<Pool> | null = null;

/** Connects once and makes the two tables if they are not there yet. */
function connect(): Promise<Pool> {
  ready ??= (async () => {
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: databaseUrl(), max: 3, idleTimeoutMillis: 5000, connectionTimeoutMillis: 10000 });
    // An idle connection that the database closes is replaced on the next request.
    pool.on('error', (error) => console.error('Database connection closed:', error.message));
    await pool.query('CREATE TABLE IF NOT EXISTS dispatch_data (id int PRIMARY KEY, data jsonb)');
    await pool.query('CREATE TABLE IF NOT EXISTS dispatch_files (name text PRIMARY KEY, bytes bytea NOT NULL)');
    await pool.query('INSERT INTO dispatch_data (id, data) VALUES (1, NULL) ON CONFLICT (id) DO NOTHING');
    return pool;
  })().catch((error) => {
    ready = null; // try again on the next request
    throw error;
  });
  return ready;
}

/** The saved data, or null when nothing was saved yet. */
export async function readOnline(): Promise<unknown> {
  const pool = await connect();
  const { rows } = await pool.query('SELECT data FROM dispatch_data WHERE id = 1');
  return rows[0]?.data ?? null;
}

/** Changes the data while holding a lock, so two saves at the same time cannot overwrite each other. */
export async function changeOnline<T>(work: (saved: unknown) => { data: unknown; result: T }): Promise<T> {
  const client = await (await connect()).connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT data FROM dispatch_data WHERE id = 1 FOR UPDATE');
    const { data, result } = work(rows[0]?.data ?? null);
    await client.query('UPDATE dispatch_data SET data = $1 WHERE id = 1', [JSON.stringify(data)]);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function saveFileOnline(name: string, bytes: Uint8Array): Promise<void> {
  await (await connect()).query('INSERT INTO dispatch_files (name, bytes) VALUES ($1, $2)', [name, Buffer.from(bytes)]);
}

export async function readFileOnline(name: string): Promise<Buffer | null> {
  const { rows } = await (await connect()).query('SELECT bytes FROM dispatch_files WHERE name = $1', [name]);
  return rows[0]?.bytes ?? null;
}

export async function deleteFileOnline(name: string): Promise<void> {
  await (await connect()).query('DELETE FROM dispatch_files WHERE name = $1', [name]);
}
