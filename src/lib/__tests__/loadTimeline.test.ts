import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline } from '../loadTimeline';
import type { ActivityEntry } from '../db';

const base = { collection: 'loads' as const, recordId: 'L1', recordLabel: 'XYZ-1' };
const names = { carriers: { c1: 'Carrier A' }, trucks: { t1: 'Unit 26' }, drivers: { d1: 'Sam' } };

test('timeline: notes and changes together, newest first, in plain words', () => {
  const activity: ActivityEntry[] = [
    { ...base, id: 'a1', at: '2026-12-11T09:00:00Z', action: 'created', changes: [], reason: 'Saved from Call Desk' },
    { ...base, id: 'a2', at: '2026-12-11T10:00:00Z', action: 'updated', reason: 'Checklist item ticked (by Abu)', changes: [{ field: 'checks', from: {}, to: { 'found.fit': { by: 'Abu', at: 'x' } } }] },
    { ...base, id: 'a3', at: '2026-12-11T11:00:00Z', action: 'updated', reason: 'x', changes: [{ field: 'stage', from: 'found', to: 'waiting_carrier_ok' }, { field: 'driverId', from: null, to: 'd1' }] },
    // Adding a note logs a change to "timeline": the note itself is shown instead.
    { ...base, id: 'a4', at: '2026-12-11T12:00:00Z', action: 'updated', reason: 'Call logged', changes: [{ field: 'timeline', from: [], to: [] }] },
  ];
  const notes = [{ id: 'n1', at: '2026-12-11T12:00:00Z', by: 'Abu', kind: 'call' as const, text: 'Called carrier, they approved' }];

  const t = buildTimeline(activity, notes, names);
  assert.deepEqual(t.map((i) => i.title), ['Call', 'Change', 'Change', 'Load created']);
  assert.deepEqual(t[1].lines, ['Stage: Found → Waiting for carrier OK', 'Driver: none → Sam']);
  assert.deepEqual(t[2].lines, ['Ticked: Checked the load fits the truck (equipment, weight, size)']);
});
