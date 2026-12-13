import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  RecordNotFoundError,
  createRecord,
  deleteRecord,
  getRecord,
  listActivity,
  listRecords,
  updateRecord,
} from '../db';

let tempDir: string;

before(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dispatch-desk-test-'));
  process.env.DISPATCH_DATA_DIR = tempDir;
});

after(async () => {
  delete process.env.DISPATCH_DATA_DIR;
  await fs.rm(tempDir, { recursive: true, force: true });
});

test('starts empty when there is no data file yet', async () => {
  assert.deepEqual(await listRecords('carriers'), []);
});

test('creates a record, saves it to the file, and logs it', async () => {
  const carrier = await createRecord('carriers', { name: 'ABC Trucking', mcNumber: '123456' });
  assert.ok(carrier.id);
  assert.equal(carrier.name, 'ABC Trucking');

  // The data is really on disk (so it survives an app restart).
  const file = JSON.parse(await fs.readFile(path.join(tempDir, 'db.json'), 'utf8'));
  assert.equal(file.records.carriers[0].name, 'ABC Trucking');

  const [entry] = await listActivity({ recordId: carrier.id });
  assert.equal(entry.action, 'created');
  assert.equal(entry.recordLabel, 'ABC Trucking');
});

test('ignores attempts to set id or dates', async () => {
  const record = await createRecord('brokers', { name: 'XYZ Logistics', id: 'hacked', createdAt: 'yesterday' });
  assert.notEqual(record.id, 'hacked');
  assert.notEqual(record.createdAt, 'yesterday');
});

test('update logs only the fields that changed, with the reason', async () => {
  const carrier = await createRecord('carriers', { name: 'Fast Freight', phone: '555-0100', mcNumber: '111' });
  const updated = await updateRecord('carriers', carrier.id, { phone: '555-0199', mcNumber: '111' }, 'New office number');
  assert.equal(updated.phone, '555-0199');
  assert.equal(updated.name, 'Fast Freight');

  const [entry] = await listActivity({ recordId: carrier.id });
  assert.equal(entry.action, 'updated');
  assert.deepEqual(entry.changes, [{ field: 'phone', from: '555-0100', to: '555-0199' }]);
  assert.equal(entry.reason, 'New office number');
});

test('an update that changes nothing adds no log entry', async () => {
  const carrier = await createRecord('carriers', { name: 'Same Co' });
  await updateRecord('carriers', carrier.id, { name: 'Same Co' });
  assert.equal((await listActivity({ recordId: carrier.id })).length, 1);
});

test('delete removes the record but keeps a copy in the log', async () => {
  const truck = await createRecord('trucks', { unitNumber: 'T-104' });
  await deleteRecord('trucks', truck.id, 'Entered twice');
  await assert.rejects(getRecord('trucks', truck.id), RecordNotFoundError);

  const [entry] = await listActivity({ recordId: truck.id });
  assert.equal(entry.action, 'deleted');
  assert.equal(entry.reason, 'Entered twice');
  assert.deepEqual(entry.changes, [{ field: 'unitNumber', from: 'T-104', to: null }]);
});

test('missing ids give a clear not-found error', async () => {
  await assert.rejects(updateRecord('loads', 'nope', { x: 1 }), RecordNotFoundError);
});

test('many saves at once are all kept', async () => {
  await Promise.all(
    Array.from({ length: 20 }, (_, i) => createRecord('drivers', { name: `Driver ${i}` }))
  );
  assert.equal((await listRecords('drivers')).length, 20);
});

test('a damaged data file is never overwritten', async () => {
  const file = path.join(tempDir, 'db.json');
  const good = await fs.readFile(file, 'utf8');
  await fs.writeFile(file, '{ broken', 'utf8');
  await assert.rejects(createRecord('carriers', { name: 'Should not save' }), /damaged/);
  assert.equal(await fs.readFile(file, 'utf8'), '{ broken');
  await fs.writeFile(file, good, 'utf8');
});

test('many saves and reads at the same time: no save fails or gets lost', async () => {
  const before = (await listRecords('carriers')).length;
  const work: Promise<unknown>[] = [];
  for (let i = 0; i < 40; i++) {
    work.push(createRecord('carriers', { companyName: `Busy ${i}` }));
    for (let k = 0; k < 5; k++) work.push(listRecords('carriers'));
  }
  await Promise.all(work);
  assert.equal((await listRecords('carriers')).length, before + 40);
});
