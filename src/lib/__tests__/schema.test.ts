import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyCarrierFields } from '../carrierReadiness';
import { COLLECTIONS } from '../collections';
import { emptyDriverFields, emptyTruckFields } from '../fleet';
import { emptyLoad } from '../loads';
import { INDEXES, SCHEMA, mongoValidator, schemaProblems } from '../schema';

test('new, empty records fit the schema', () => {
  assert.deepEqual(schemaProblems('carriers', { ...emptyCarrierFields() }), []);
  assert.deepEqual(schemaProblems('trucks', { ...emptyTruckFields() }), []);
  assert.deepEqual(schemaProblems('drivers', { ...emptyDriverFields() }), []);
  assert.deepEqual(schemaProblems('loads', { ...emptyLoad() }), []);
  assert.deepEqual(schemaProblems('market_rates', { city: '', state: 'TX', equipment: 'reefer', outPerMile: null, inPerMile: 2.1, loads: null, trucks: null, seenOn: '2026-12-31', source: '', note: '' }), []);
});

test('wrong data is refused with a clear reason', () => {
  assert.deepEqual(schemaProblems('trucks', { lengthFeet: '53' }), ['"lengthFeet" must be number']);
  assert.deepEqual(schemaProblems('calls', { status: 'maybe' }), ['"status" cannot be "maybe"']);
  assert.deepEqual(schemaProblems('carriers', { companyName: null }), ['"companyName" must be text']);
  assert.deepEqual(schemaProblems('trucks', { lengthFeet: null, carrierId: null }), []);
});

test('every link and index points to something that exists', () => {
  for (const name of COLLECTIONS) {
    for (const rule of Object.values(SCHEMA[name])) if (rule.ref) assert.ok(COLLECTIONS.includes(rule.ref));
    for (const index of INDEXES[name]) for (const key of Object.keys(index)) assert.ok(key in SCHEMA[name], `${name}.${key}`);
    assert.ok(mongoValidator(name).$jsonSchema.required.includes('id'));
  }
});
