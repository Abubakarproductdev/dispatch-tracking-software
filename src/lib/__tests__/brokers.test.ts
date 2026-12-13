import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  approvedCount,
  emptyBrokerFields,
  getBrokerWarnings,
  getCarrierSetup,
  packetStatusFor,
  updateCarrierSetup,
} from '../brokers';
import type { BrokerFields } from '@/types/broker';

function completeBroker(): BrokerFields {
  return {
    ...emptyBrokerFields(),
    companyName: 'XYZ Logistics',
    mcNumber: '555555',
    mainPhone: '555-0123',
    authorityResult: 'active',
    paymentTermsDays: 30,
    invoiceChannel: 'email',
    invoiceSendTo: 'ap@xyz.example',
    packetItems: ['w9', 'coi', 'broker_carrier_agreement'],
  };
}

test('plan test: same broker is Approved for Carrier A and Not sent for Carrier B', () => {
  let broker = completeBroker();
  broker = updateCarrierSetup(broker, 'carrier-A', { status: 'sent', sentOn: '2026-12-01', sentTo: 'setup@xyz.example' });
  broker = updateCarrierSetup(broker, 'carrier-A', { status: 'approved', responseOn: '2026-12-02' });

  assert.equal(packetStatusFor(broker, 'carrier-A'), 'approved');
  assert.equal(packetStatusFor(broker, 'carrier-B'), 'not_sent');

  // The earlier "sent" details are kept when it is approved.
  const setupA = getCarrierSetup(broker, 'carrier-A');
  assert.equal(setupA.sentOn, '2026-12-01');
  assert.equal(setupA.sentTo, 'setup@xyz.example');
  assert.equal(broker.carrierSetups.length, 1);
});

test('changing one carrier never changes another', () => {
  let broker = completeBroker();
  broker = updateCarrierSetup(broker, 'carrier-A', { status: 'approved' });
  broker = updateCarrierSetup(broker, 'carrier-B', { status: 'rejected', note: 'Insurance limit too low' });
  assert.equal(packetStatusFor(broker, 'carrier-A'), 'approved');
  assert.equal(packetStatusFor(broker, 'carrier-B'), 'rejected');
  assert.equal(approvedCount(broker), 1);
});

test('a complete broker has no warnings', () => {
  assert.deepEqual(getBrokerWarnings(completeBroker()), []);
});

test('a new broker lists what to check', () => {
  const warnings = getBrokerWarnings({ ...emptyBrokerFields(), companyName: 'New Co' });
  assert.deepEqual(warnings, [
    'Broker authority not checked on FMCSA yet',
    'MC number missing',
    'No phone number',
    'Payment terms unknown',
    'Where to send invoices not entered',
    'Setup packet requirements not entered',
  ]);
});

test('inactive broker authority says do not book', () => {
  const b = { ...completeBroker(), authorityResult: 'inactive' as const };
  assert.deepEqual(getBrokerWarnings(b), ['Broker authority is NOT active on FMCSA: do not book']);
});

test('a contact phone counts when the main phone is empty', () => {
  const b = {
    ...completeBroker(),
    mainPhone: '',
    contacts: [{ id: '1', name: 'Jo', role: 'Dispatch', phone: '555-0999', email: '' }],
  };
  assert.deepEqual(getBrokerWarnings(b), []);
});
