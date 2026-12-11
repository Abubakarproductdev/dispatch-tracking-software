import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRecord } from '../db';
import { createEmptyLoadDraft } from '../defaults';
import { loadFromCall } from '../loads';
import { checkLoadUpdate } from '../bookingGuard';

let tempDir: string;
before(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dispatch-desk-guard-'));
  process.env.DISPATCH_DATA_DIR = tempDir;
});
after(async () => {
  delete process.env.DISPATCH_DATA_DIR;
  await fs.rm(tempDir, { recursive: true, force: true });
});

function loadFields(loadId: string, stage: 'rc_check' | 'booked', truckId: string) {
  const d = createEmptyLoadDraft(null, 'Abu');
  d.broker.loadId = loadId;
  d.stops = d.stops.map((s, i) => ({ ...s, city: 'X', state: 'IL', date: i === 0 ? '2026-12-14' : '2026-12-15', timeZone: 'America/Chicago' }));
  return { ...loadFromCall(d, { brokerId: null, carrierId: 'c1', carrierName: 'A', truckId, truckLabel: 'Unit 1', stage }) };
}

test('server refuses "Booked" while blockers remain, and says why', async () => {
  const load = await createRecord('loads', loadFields('L-1', 'rc_check', 't1'));
  const refused = await checkLoadUpdate(load.id, { stage: 'booked' });
  assert.equal(refused?.title, 'Cannot book this load yet');
  assert.ok(refused?.reasons.includes('Carrier has not approved this load yet'));
  assert.ok(refused?.reasons.includes('Rate confirmation not received yet'));
});

test('server allows ordinary changes (notes, ticks) without booking checks', async () => {
  const load = await createRecord('loads', loadFields('L-2', 'rc_check', 't1'));
  assert.equal(await checkLoadUpdate(load.id, { checks: { 'rc.signed': { by: 'Abu', at: 'x' } } }), null);
});

test('server refuses moving a booked load onto a truck that is busy at the same time', async () => {
  await createRecord('loads', loadFields('BUSY', 'booked', 't7'));
  const mine = await createRecord('loads', loadFields('MINE', 'booked', 't1'));
  const refused = await checkLoadUpdate(mine.id, { truckId: 't7' });
  assert.equal(refused?.title, 'Cannot assign this truck');
  assert.match(refused?.reasons[0] ?? '', /already booked on load BUSY/);
});
