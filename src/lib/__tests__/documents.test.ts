import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRecord, listRecords } from '../db';
import { createEmptyLoadDraft } from '../defaults';
import { loadFromCall } from '../loads';
import { docState } from '../documents';
import { getNextAction } from '../loadStages';
import { POST as upload } from '../../app/api/files/route';
import { GET as download } from '../../app/api/files/[id]/route';

let tempDir: string;
before(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dispatch-desk-docs-'));
  process.env.DISPATCH_DATA_DIR = tempDir;
});
after(async () => {
  delete process.env.DISPATCH_DATA_DIR;
  await fs.rm(tempDir, { recursive: true, force: true });
});

function form(fields: Record<string, string>, file: File | null) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  if (file) f.set('file', file);
  return new Request('http://localhost/api/files', { method: 'POST', body: f });
}

test('docState picks the best status: checked > received > needs replacement > missing', () => {
  assert.equal(docState([], 'pod'), 'missing');
  assert.equal(docState([{ type: 'pod', status: 'needs_replacement' }], 'pod'), 'needs_replacement');
  assert.equal(docState([{ type: 'pod', status: 'needs_replacement' }, { type: 'pod', status: 'received' }], 'pod'), 'received');
  assert.equal(docState([{ type: 'bol', status: 'checked' }], 'pod'), 'missing');
});

test('Step 12: upload a POD to a load: stored privately, shows for the load, and the POD checklist item is done', async () => {
  const d = createEmptyLoadDraft(null, 'Abu');
  const load = await createRecord('loads', { ...loadFromCall(d, { brokerId: null, carrierId: null, carrierName: '', truckId: null, truckLabel: '', stage: 'delivered' }) });
  const pdf = new File([new Uint8Array([37, 80, 68, 70, 45])], 'pod 123.pdf', { type: 'application/pdf' });
  const res = await upload(form({ ownerType: 'load', ownerId: load.id, type: 'pod', uploadedBy: 'Abu' }, pdf));
  assert.equal(res.status, 201);
  const { record } = (await res.json()) as { record: { id: string; storedAs: string; status: string; loadId: string } };
  assert.equal(record.status, 'received');
  assert.equal(record.loadId, load.id);
  await fs.access(path.join(tempDir, 'files', record.storedAs)); // file is in the private folder

  const docs = (await listRecords('documents')).filter((x) => x.loadId === load.id) as unknown as { type: 'pod'; status: 'received' }[];
  assert.equal(docState(docs, 'pod'), 'received');
  const next = getNextAction({ load: load as never, broker: null, docs });
  assert.ok(!next.missing.some((m) => m.id === 'delivered.pod'));
  assert.ok(getNextAction({ load: load as never, broker: null, docs: [{ type: 'pod', status: 'needs_replacement' }] }).missing.some((m) => m.id === 'delivered.pod'), 'acceptance 28: unreadable POD still pending');

  const got = await download(new Request(`http://localhost/api/files/${record.id}`), { params: Promise.resolve({ id: record.id }) } as never);
  assert.equal(got.headers.get('content-type'), 'application/pdf');
  assert.equal(got.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(new Uint8Array(await got.arrayBuffer()), new Uint8Array([37, 80, 68, 70, 45]));
});

test('upload refuses unsafe or incomplete uploads', async () => {
  const load = await createRecord('loads', { brokerLoadNumber: 'X' });
  const html = new File(['<script>alert(1)</script>'], 'x.html', { type: 'text/html' });
  assert.equal((await upload(form({ ownerType: 'load', ownerId: load.id, type: 'pod', uploadedBy: 'Abu' }, html))).status, 415);
  const pdf = new File(['%PDF'], 'a.pdf', { type: 'application/pdf' });
  assert.equal((await upload(form({ ownerType: 'load', ownerId: load.id, type: 'pod', uploadedBy: '' }, pdf))).status, 400);
  assert.equal((await upload(form({ ownerType: 'load', ownerId: 'nope', type: 'pod', uploadedBy: 'Abu' }, pdf))).status, 404);
  assert.equal((await upload(form({ ownerType: 'load', ownerId: load.id, type: 'pod', uploadedBy: 'Abu' }, null))).status, 400);
});
