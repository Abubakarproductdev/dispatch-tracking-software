import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findTruckConflicts, zonedToUtc } from '../booking';
import { emptyLoad } from '../loads';
import type { LoadFields, LoadStage } from '@/types/loadRecord';

function makeLoad(id: string, pickup: string, delivery: string): LoadFields & { id: string } {
  const l = emptyLoad();
  l.call.stops = l.call.stops.map((s, i) => ({ ...s, date: i ? delivery : pickup, startTime: i ? '07:00' : '08:00', endTime: i ? '09:00' : '10:00', timeZone: 'America/Chicago' }));
  return { ...l, id, truckId: 't1', stage: 'rc_check' as LoadStage };
}

test('the same truck on a booked load at the same time is found', () => {
  const load = makeLoad('NEW', '2026-12-15', '2026-12-16');
  const other = { ...makeLoad('OLD', '2026-12-14', '2026-12-15'), stage: 'booked' as const };
  assert.deepEqual(findTruckConflicts(load, [load, other]).map((l) => l.id), ['OLD']);
  // Without dates nobody can tell, so a person must look.
  assert.equal(findTruckConflicts({ ...emptyLoad(), id: 'E', truckId: 't1' }, [other]).length, 1);
});

test('truck is free when the times do not overlap, or the other load is not booked', () => {
  const load = makeLoad('NEW', '2026-12-15', '2026-12-16');
  load.call.stops[0].startTime = '12:00'; // other load delivers 07:00–09:00 the same day
  load.call.stops[0].endTime = '14:00';
  const other = { ...makeLoad('OLD', '2026-12-14', '2026-12-15'), stage: 'in_transit' as const };
  assert.deepEqual(findTruckConflicts(load, [other]), []);
  const notBooked = { ...makeLoad('X', '2026-12-15', '2026-12-16'), stage: 'waiting_carrier_ok' as const };
  assert.deepEqual(findTruckConflicts(load, [notBooked]), []);
  const differentTruck = { ...makeLoad('Y', '2026-12-15', '2026-12-16'), stage: 'booked' as const, truckId: 't9' };
  assert.deepEqual(findTruckConflicts(load, [differentTruck]), []);
});

test('local times convert to UTC with daylight saving', () => {
  assert.equal(new Date(zonedToUtc('2026-12-14', '08:00', 'America/Chicago')).toISOString(), '2026-12-14T14:00:00.000Z');
  assert.equal(new Date(zonedToUtc('2026-07-14', '08:00', 'America/Chicago')).toISOString(), '2026-07-14T13:00:00.000Z');
});
