/**
 * Private file storage: uploaded files live in .data/files (or the online database), never in the browser.
 * Files are saved under a random name, so a file name can never point outside the folder.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { deleteFileOnline, readFileOnline, saveFileOnline, usesOnlineDb } from './onlineDb';

function filesDir(): string {
  return path.join(process.env.DISPATCH_DATA_DIR || path.join(process.cwd(), '.data'), 'files');
}

const SAFE_NAME = /^[0-9a-f-]{36}\.[a-z0-9]{2,5}$/;

export async function saveFile(bytes: Uint8Array, extension: string): Promise<string> {
  const storedAs = `${randomUUID()}${extension}`;
  if (usesOnlineDb()) {
    await saveFileOnline(storedAs, bytes);
    return storedAs;
  }
  await fs.mkdir(filesDir(), { recursive: true });
  await fs.writeFile(path.join(filesDir(), storedAs), bytes);
  return storedAs;
}

export async function readFile(storedAs: string): Promise<Buffer> {
  if (!SAFE_NAME.test(storedAs)) throw new Error('Bad file name');
  if (usesOnlineDb()) {
    const bytes = await readFileOnline(storedAs);
    if (!bytes) throw Object.assign(new Error('File not found'), { code: 'ENOENT' });
    return bytes;
  }
  return fs.readFile(path.join(filesDir(), storedAs));
}

export async function deleteFile(storedAs: string): Promise<void> {
  if (!SAFE_NAME.test(storedAs)) return;
  if (usesOnlineDb()) return deleteFileOnline(storedAs);
  await fs.rm(path.join(filesDir(), storedAs), { force: true });
}
