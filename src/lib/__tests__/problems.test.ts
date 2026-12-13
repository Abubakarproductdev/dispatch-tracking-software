import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROBLEM_TEMPLATES, blockingProblems, brokerMessageFor, closeBlockers, isOverdue, moneyCounts, moneyText, newProblem, problemTemplate } from '../problems';
import type { ProblemType } from '@/types/problem';

const base = { loadId: 'L1', loadNumber: 'XYZ-1', carrierId: 'c1', carrierName: 'A', truckId: 't1', reportedBy: 'Abu', reportedAt: '2026-12-14T10:00:00Z', location: '', description: 'x', owner: 'Abu', dueAt: '2026-12-14T11:00:00Z' };
const open = (type: ProblemType) => newProblem(type, base);

test('every problem in the plan has steps and a broker message with the load number', () => {
  const plan: ProblemType[] = ['lumper', 'detention', 'layover', 'driver_assist', 'tonu', 'facility_closed', 'long_loading', 'breakdown', 'accident', 'theft', 'running_late', 'missed_appointment', 'reefer_temp', 'overweight', 'driver_cancels', 'broker_cancels', 'broker_silent', 'wrong_address', 'shortage', 'damage', 'receiver_refuses'];
  for (const type of plan) {
    const t = problemTemplate(type);
    assert.equal(t.type, type, type);
    assert.ok(t.steps.length >= 2, type);
    assert.match(brokerMessageFor(t, 'XYZ-1'), /XYZ-1/, type);
  }
  assert.equal(new Set(PROBLEM_TEMPLATES.map((t) => t.type)).size, PROBLEM_TEMPLATES.length);
  assert.match(problemTemplate('theft').safety!, /911/);
  assert.ok(problemTemplate('driver_cancels').steps.some((s) => /WITHOUT a TONU/.test(s)));
  assert.ok(problemTemplate('driver_cancels').steps.some((s) => /substitute truck/.test(s)));
  assert.ok(problemTemplate('shortage').steps.some((s) => /NOT sign a clean POD/.test(s)));
});

test('a problem has an owner, severity, due time, and needs a close reason', () => {
  const p = open('running_late'); // acceptance 17
  assert.equal(p.severity, 'action');
  assert.equal(p.owner, 'Abu');
  assert.ok(isOverdue(p, Date.parse('2026-12-14T12:00:00Z')));
  assert.ok(!isOverdue(p, Date.parse('2026-12-14T10:30:00Z')));
  assert.deepEqual(closeBlockers(p, ''), ['Write how it was resolved (close reason)']);
  assert.deepEqual(closeBlockers(p, 'Delivered at 3 PM, broker informed'), []);
});

test('acceptance 19, 30, 31, 32: money counts only when confirmed in writing (and a lumper needs its receipt)', () => {
  const det = open('detention');
  det.money!.amount = 150;
  assert.equal(moneyCounts(det), false, '31: requested but not approved is not revenue');
  assert.match(moneyText(det), /NOT counted/);
  assert.ok(closeBlockers(det, 'done').some((b) => /confirmed in writing or denied/.test(b)));
  det.money!.status = 'confirmed_in_writing';
  assert.equal(moneyCounts(det), false, 'no written proof yet');
  det.money!.writtenProof = 'Email from Jane, revised RC #2';
  assert.equal(moneyCounts(det), true, '30: approved in writing');

  const lumper = open('lumper');
  lumper.money = { ...lumper.money!, amount: 200, status: 'confirmed_in_writing', writtenProof: 'Comcheck approval by email' };
  assert.equal(moneyCounts(lumper), false, '32: receipt missing, not verified');
  assert.ok(closeBlockers(lumper, 'paid').includes('Lumper receipt not received yet'));
  lumper.money.receiptReceived = true;
  assert.equal(moneyCounts(lumper), true);

  const denied = open('tonu');
  denied.money!.status = 'denied';
  assert.equal(moneyCounts(denied), false);
});

test('acceptance 20, 22, 23, 26: blocking problems stop the load; others do not', () => {
  for (const type of ['weight_differs', 'hos', 'breakdown', 'receiver_refuses', 'facility_closed', 'accident', 'theft'] as ProblemType[]) {
    assert.equal(blockingProblems([open(type)]).length, 1, type);
  }
  assert.deepEqual(blockingProblems([open('running_late'), open('pod_problem')]), []);
  const closed = { ...open('receiver_refuses'), status: 'closed' as const };
  assert.deepEqual(blockingProblems([closed]), []);
  const raised = { ...open('running_late'), severity: 'critical' as const };
  assert.deepEqual(blockingProblems([raised]), ['Running late']);
});

test('acceptance 21 and 29: shortage keeps counts; damage keeps evidence steps', () => {
  const s = open('shortage');
  assert.deepEqual(s.counts, { expected: null, actual: null, unit: 'pieces' });
  assert.ok(problemTemplate('damage').steps.some((x) => /Photos/.test(x)));
  assert.ok(problemTemplate('damage').steps.some((x) => /never change documents/.test(x)));
});
