import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRecord, updateRecord } from '../db';
import { createEmptyLoadDraft } from '../defaults';
import { loadFromCall } from '../loads';
import { emptyCarrierFields } from '../carrierReadiness';
import { balance, dueDateFor, invoiceState, isDuplicateNumber, isInvoiceOverdue, payToFor, sendBlockers, suggestInvoiceNumber, suggestLines } from '../invoices';
import { newProblem } from '../problems';
import { checkInvoiceSave } from '../invoiceGuard';
import { checkLoadUpdate } from '../bookingGuard';
import type { InvoiceFields } from '@/types/invoice';

let tempDir: string;
before(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dispatch-desk-inv-'));
  process.env.DISPATCH_DATA_DIR = tempDir;
});
after(async () => {
  delete process.env.DISPATCH_DATA_DIR;
  await fs.rm(tempDir, { recursive: true, force: true });
});

function makeLoad(stage: 'delivered' | 'invoiced' = 'delivered') {
  const d = createEmptyLoadDraft(null, 'Abu');
  d.broker.loadId = 'XYZ-9';
  d.rate.brokerBaseRate = 2100;
  d.rate.isAllIn = 'no';
  d.rate.linehaul = 1800;
  d.rate.fuelSurcharge = 300;
  return loadFromCall(d, { brokerId: null, carrierId: 'c1', carrierName: 'A', truckId: null, truckLabel: '', stage });
}

const base = { loadId: 'L1', loadNumber: 'XYZ-9', carrierId: 'c1', carrierName: 'A', truckId: null, reportedBy: 'Abu', reportedAt: 'x', location: '', description: '', owner: 'Abu', dueAt: null };

function invoice(over: Partial<InvoiceFields> = {}): InvoiceFields {
  return {
    invoiceNumber: 'INV-1001', loadId: 'L1', loadNumber: 'XYZ-9', carrierId: 'c1', carrierName: 'A', brokerId: null, brokerName: 'XYZ',
    lines: [{ id: 'a', kind: 'linehaul', description: 'Linehaul', amount: 2100, problemId: null }],
    payTo: { kind: 'factoring', name: 'Fast Factor', details: '' }, createdBy: 'Abu',
    sentAt: null, sentTo: null, sentChannel: null, sentToAddress: '', sentBy: '', dueDate: null, payments: [], shortPaid: false, shortPaidProblemId: null, notes: '',
    ...over,
  };
}

test('lines: linehaul + fuel, only written-confirmed extras, lumper on its own line', () => {
  const det = { ...newProblem('detention', base), id: 'p1' };
  det.money = { ...det.money!, amount: 150, status: 'confirmed_in_writing', writtenProof: 'Email 12/14' };
  const pending = { ...newProblem('layover', base), id: 'p2' };
  pending.money = { ...pending.money!, amount: 250 };
  const lumper = { ...newProblem('lumper', base), id: 'p3' };
  lumper.money = { ...lumper.money!, amount: 200, status: 'confirmed_in_writing', writtenProof: 'Comcheck', receiptReceived: true };

  const { lines, leftOut } = suggestLines(makeLoad(), [det, pending, lumper]);
  assert.deepEqual(lines.map((l) => [l.kind, l.amount]), [['linehaul', 1800], ['fuel', 300], ['accessorial', 150], ['lumper', 200]]);
  assert.deepEqual(leftOut, ['Layover $250: not confirmed in writing'], 'acceptance 31: unapproved money is left out');
});

test('pay to: factoring if NOA, carrier with voided check otherwise, never guessed', () => {
  const c = { ...emptyCarrierFields(), companyName: 'A Trucking', address: '1 Road, TX' };
  assert.equal(payToFor({ ...c, usesFactoring: 'unknown' }, []).payTo, null);
  const f = payToFor({ ...c, usesFactoring: 'yes', factoringCompany: 'Fast Factor' }, []);
  assert.equal(f.payTo?.kind, 'factoring');
  assert.deepEqual(f.warnings, ['NOA (notice of assignment) is not on file for this carrier']);
  assert.deepEqual(payToFor({ ...c, usesFactoring: 'yes', factoringCompany: 'Fast Factor' }, [{ type: 'noa', status: 'checked' }]).warnings, []);
  assert.equal(payToFor({ ...c, usesFactoring: 'no' }, [{ type: 'voided_check', status: 'received' }]).payTo?.kind, 'carrier');
});

test('ready to send only with RC + BOL + POD (+ lumper receipt when there is a lumper line)', () => {
  const inv = invoice();
  assert.deepEqual(sendBlockers(inv, []), ['Rate confirmation not uploaded', 'BOL not uploaded', 'POD (signed, readable) not uploaded']);
  const docs = [{ type: 'rate_confirmation', status: 'checked' }, { type: 'bol', status: 'received' }, { type: 'pod', status: 'needs_replacement' }] as const;
  assert.deepEqual(sendBlockers(inv, [...docs]), ['POD (signed, readable) needs replacement']);
  const ok = [...docs.slice(0, 2), { type: 'pod', status: 'checked' } as const];
  assert.deepEqual(sendBlockers(inv, ok), []);
  assert.deepEqual(sendBlockers(inv, [{ type: 'rate_confirmation_signed', status: 'received' }, ...ok.slice(1)]), [], 'the signed copy counts');
  assert.deepEqual(sendBlockers(invoice({ lines: [...inv.lines, { id: 'l', kind: 'lumper', description: 'Lumper', amount: 200, problemId: null }] }), ok), ['Lumper receipt not uploaded']);
});

test('acceptance 33, 34, 35: sent time/channel, short pay balance, payment needs proof', () => {
  const sent = invoice({ sentAt: '2026-12-15T15:00:00Z', sentTo: 'factoring', sentChannel: 'factoring_portal', dueDate: dueDateFor('2026-12-15', 30) });
  assert.equal(sent.dueDate, '2027-01-14');
  assert.equal(invoiceState(sent), 'sent');
  assert.ok(isInvoiceOverdue(sent, '2027-01-20'));
  const part = { ...sent, payments: [{ id: 'p', receivedOn: '2027-01-10', amount: 1900, from: 'factoring' as const, proof: 'ACH 7781', recordedBy: 'Abu', recordedAt: 'x' }] };
  assert.equal(invoiceState(part), 'partly_paid');
  assert.equal(balance(part), 200);
  assert.equal(invoiceState({ ...part, shortPaid: true }), 'short_paid');
  assert.equal(invoiceState({ ...part, payments: [...part.payments, { ...part.payments[0], id: 'q', amount: 200 }] }), 'paid');
});

test('acceptance 36: duplicate invoice number for the same carrier is blocked (server too)', async () => {
  const list = [{ id: 'i1', carrierId: 'c1', invoiceNumber: 'INV-1001' }];
  assert.ok(isDuplicateNumber(list, 'c1', ' inv-1001 '));
  assert.ok(!isDuplicateNumber(list, 'c2', 'INV-1001'), 'another carrier may use the same number');
  assert.ok(!isDuplicateNumber(list, 'c1', 'INV-1001', 'i1'), 'saving the same invoice again is fine');
  assert.equal(suggestInvoiceNumber(list, 'c1'), 'INV-1002');
  assert.equal(suggestInvoiceNumber(list, 'c9'), 'INV-1001');

  await createRecord('invoices', invoice() as never);
  assert.match((await checkInvoiceSave({ ...invoice() }, null)) ?? '', /already used for this carrier/);
  assert.equal(await checkInvoiceSave({ ...invoice(), carrierId: 'c2' }, null), null);
});

test('acceptance 37 and billing stages: invoiced/paid must match the invoice; a paid load is closed', async () => {
  const load = await createRecord('loads', { ...makeLoad('delivered') });
  assert.equal((await checkLoadUpdate(load.id, { stage: 'invoiced' }))?.title, 'Cannot mark as invoiced');
  const inv = await createRecord('invoices', invoice({ loadId: load.id, invoiceNumber: 'INV-2001' }) as never);
  await updateRecord('invoices', inv.id, { sentAt: '2026-12-15T15:00:00Z' });
  assert.equal(await checkLoadUpdate(load.id, { stage: 'invoiced' }), null);
  await updateRecord('loads', load.id, { stage: 'invoiced' });
  assert.equal((await checkLoadUpdate(load.id, { stage: 'paid' }))?.title, 'Cannot mark as paid');
  await updateRecord('invoices', inv.id, { payments: [{ id: 'p', receivedOn: '2027-01-10', amount: 2100, from: 'factoring', proof: 'ACH 1', recordedBy: 'Abu', recordedAt: 'x' }] });
  assert.equal(await checkLoadUpdate(load.id, { stage: 'paid' }), null);
  await updateRecord('loads', load.id, { stage: 'paid' });
  assert.equal((await checkLoadUpdate(load.id, { brokerLoadNumber: 'CHANGED' }))?.title, 'This load is paid and closed');
  assert.equal(await checkLoadUpdate(load.id, { tasks: {} }), null, 'your own dispatch fee can still be ticked');
  assert.equal((await checkLoadUpdate(load.id, { tasks: {}, call: {} }))?.title, 'This load is paid and closed');
  assert.equal((await checkLoadUpdate(load.id, { stage: 'invoiced' }))?.title, 'Cannot reopen without a reason');
  assert.equal(await checkLoadUpdate(load.id, { stage: 'invoiced' }, 'Broker clawed back $200'), null);
});
