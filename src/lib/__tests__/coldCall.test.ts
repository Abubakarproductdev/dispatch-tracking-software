import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyCarrierFields } from '../carrierReadiness';
import { applyToCarrier, applyToTruck, findSameCarrier, newTruckFor } from '../calls/carrierFromCall';
import { COLD_PERSON, COLD_REPLIES, COLD_SCRIPT, COLD_SHEET, coldCarryOver, coldOutcome } from '../calls/coldCall';
import { finishProblems, OUTCOMES, phoneWarning } from '../calls/outcomes';
import { allQuestions, chooseReply, movedQuestions, sayText, sheetSummary, type SheetState } from '../calls/sheet';
import type { CallRecord } from '@/types/call';

const ctx = { me: 'Sam', company: 'ABC Dispatch', fee: '7%', place: 'Dallas', myPhone: '5550100' };
const start: SheetState = { data: {}, path: [] };
const pick = (s: SheetState, q: string, r: string | null) => chooseReply(COLD_SHEET, s, q, r, 'now');
const stamp = { by: 'Sam', at: '2026-12-15T10:00:00.000Z', today: '2026-12-15' };

test('cold call: every line is short, has its own id and ends in a known result', () => {
  const all = allQuestions(COLD_SHEET);
  assert.equal(new Set(all.map((q) => q.id)).size, all.length);
  for (const q of all) {
    assert.ok(q.replies?.length || q.fields?.length, `${q.id} cannot be answered`);
    for (const say of [q.say, ...(q.replies ?? []).map((r) => r.say)]) {
      const text = sayText(say, {}, ctx);
      assert.ok(text.split(' ').length <= 40, `${q.id} is too long`);
      assert.ok(!/undefined|____/.test(text));
    }
    for (const r of q.replies ?? []) if (r.result) assert.ok(OUTCOMES.cold_call.includes(r.result), `${q.id}/${r.id}`);
  }
});

test('cold call: a reply that needs a call-back time has a box for it', () => {
  for (const q of allQuestions(COLD_SHEET)) {
    for (const r of q.replies ?? []) if (r.result === 'call_back_later') assert.ok(r.fields?.some((f) => f.key === 'followUpAt'), `${q.id}/${r.id}`);
  }
});

test('cold call: nothing a driver says is a dead end', () => {
  for (const q of COLD_REPLIES) {
    const reply = q.replies![0];
    assert.ok(reply.say || reply.ask, `${q.id} has no answer`);
  }
  // Something else entirely gets no advice.
  assert.ok(!allQuestions(COLD_SHEET).some((q) => q.replies?.some((r) => /something else|^other$/i.test(r.label))));
});

test('cold call: the last thing they said decides the result', () => {
  let s = pick(start, 'cold_open', 'yes');
  assert.equal(coldOutcome(s.path), null);
  s = pick(pick(s, 'say_not_interested', 'said'), 'cold_why_not', 'no');
  assert.equal(coldOutcome(s.path), 'not_interested');
  s = pick(s, 'cold_close', 'yes'); // they changed their mind
  assert.equal(coldOutcome(s.path), 'interested');
  s = pick(s, 'say_stop', 'said');
  assert.equal(coldOutcome(s.path), 'not_interested');
  assert.equal(s.data.doNotCall, 'yes');
  s = pick(s, 'say_stop', null); // tapped by mistake
  assert.equal(coldOutcome(s.path), 'interested');
  assert.equal(s.data.doNotCall, undefined);
});

test('cold call: an answer used in two places stays when only one is taken back', () => {
  let s = pick(pick(start, 'cold_finds', 'dispatcher'), 'say_dispatcher', 'said');
  s = pick(s, 'say_dispatcher', null);
  assert.equal(s.data.hasDispatcher, 'yes');
});

test('cold call: the answers become a carrier and a truck', () => {
  let s = pick(pick(start, 'cold_finds', 'self'), 'cold_hard', 'rates');
  s = pick(s, 'cold_mc', 'own');
  s = { ...s, data: { ...s.data, companyName: 'Al Trucking', ownerName: 'Al', phone: '2095550100', hoursOnLoads: '12', authorityAge: '1 to 2 years', trailerType: 'reefer', lengthFeet: '53', maxPayloadLbs: '43,000', truckCount: '2', preferredLanes: 'CA to TX', homeTime: 'weekends', minRatePerMile: '2.5', location: 'Fresno, CA' } };
  const c = applyToCarrier(emptyCarrierFields(), s.data, stamp);
  assert.deepEqual([c.companyName, c.ownerName, c.phone, c.profile.truckCount, c.profile.preferredLanes, c.profile.authorityAge], ['Al Trucking', 'Al', '2095550100', '2', 'CA to TX', '1 to 2 years']);
  assert.match(c.notes, /Low rates.*Hours a week finding loads: 12/);
  assert.equal(applyToCarrier(c, s.data, stamp).notes, c.notes); // a second call does not repeat the note
  const t = applyToTruck(newTruckFor('c1'), s.data, stamp);
  assert.deepEqual([t.equipment, t.lengthFeet, t.maxPayloadLbs, t.minTargetPerTotalMile, t.availability?.location], ['reefer', 53, 43000, 2.5, 'Fresno, CA']);
  assert.ok(sheetSummary(COLD_SHEET, s).some((l) => l.startsWith('Hardest part: Low rates')));
});

test('cold call: calling back keeps the facts, not the goodbye or where the truck was', () => {
  let s = pick(pick(pick(start, 'cold_open', 'yes'), 'cold_hard', 'home'), 'cold_close', 'think');
  s = pick(s, 'say_driving', 'said');
  s = { ...s, data: { ...s.data, ownerName: 'Al', location: 'Fresno', followUpAt: 'x', concern: 'fee' } };
  const next = coldCarryOver(s.data, s.path);
  assert.deepEqual(next.path.map((p) => p.nodeId), ['cold_hard']);
  assert.deepEqual(next.data, { painPoint: 'Getting home', ownerName: 'Al' });
});

test('cold call: what is needed before saving', () => {
  const check = (outcome: 'interested' | 'call_back_later' | 'no_answer', data = {}, followUpAt: string | null = null) => finishProblems({ kind: 'cold_call', data, outcome, followUpAt }).length;
  assert.equal(check('no_answer'), 0);
  assert.equal(check('call_back_later'), 1);
  assert.equal(check('interested'), 1);
  assert.equal(check('interested', { companyName: 'A' }), 0);
  assert.deepEqual(COLD_PERSON.map((f) => f.key), ['ownerName', 'companyName', 'phone']);
  assert.equal(COLD_SCRIPT[0].id, 'cold_open');
});

test('the same phone number is the same carrier, unless the MC or DOT says otherwise', () => {
  const saved = [{ mcNumber: '111', dotNumber: '', phone: '(209) 555-0100' }];
  assert.equal(findSameCarrier(saved, { phone: '+1 209 555 0100' }), saved[0]);
  assert.equal(findSameCarrier(saved, { phone: '2095550100', mcNumber: '222' }), null);
  assert.equal(findSameCarrier(saved, { phone: '555' }), null);
});

test('warns before calling a number again, always when they asked us to stop', () => {
  const call = (id: string, over: Partial<CallRecord>) => ({ id, kind: 'cold_call', status: 'done', followUpOf: null, startedAt: `2026-12-0${id}T10:00:00Z`, data: { phone: '2095550100' }, outcome: 'no_answer', ...over }) as CallRecord;
  const now = { id: '9', kind: 'cold_call', followUpOf: null } as const;
  const stop = call('1', { data: { phone: '+12095550100', doNotCall: 'yes' } });
  assert.match(phoneWarning([stop, call('2', {})], '2095550100', now)!, /asked not to be called/);
  assert.match(phoneWarning([call('2', {})], '2095550100', now)!, /You called this number.*No answer/);
  assert.equal(phoneWarning([call('2', {})], '2095550100', { ...now, followUpOf: '2' }), undefined);
  assert.equal(phoneWarning([call('2', {})], '2095550199', now), undefined);
});

test('cold call: a reply carries the call on, and the main list drops what it already covers', () => {
  const ids = new Set(COLD_SCRIPT.map((q) => q.id));
  for (const q of allQuestions(COLD_SHEET)) for (const r of q.replies ?? []) for (const id of [...(r.then ?? []), ...(r.covers ?? [])]) assert.ok(ids.has(id), `${q.id}/${r.id}: ${id}`);
  let s = pick(pick(start, 'cold_open', 'yes'), 'cold_finds', 'dispatcher');
  assert.equal(movedQuestions(COLD_SCRIPT, s.path).moved.size, 0);
  s = pick(s, 'cold_happy', 'no');
  const { moved, covered } = movedQuestions(COLD_SCRIPT, s.path);
  assert.deepEqual([...covered], ['cold_hard']);
  assert.deepEqual([...moved], ['cold_truck', 'cold_mc', 'cold_lanes', 'cold_rate', 'cold_place', 'cold_close', 'cold_details']);
  s = pick(pick(s, 'cold_happy_problem', 'rates'), 'cold_close', 'yes');
  assert.equal(s.data.painPoint, 'Low rates');
  assert.equal(coldOutcome(s.path), 'interested');
  // The side "I already have a dispatcher" answer does not move the main questions.
  assert.equal(movedQuestions(COLD_SCRIPT, pick(start, 'say_dispatcher', 'said').path).moved.size, 0);
});
