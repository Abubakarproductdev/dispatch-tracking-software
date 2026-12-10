import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TRUCK_PROFILES,
  createDefaultStop,
  createEmptyLoadDraft,
} from '@/lib/defaults';
import { checkTruckCompatibility } from '@/lib/compatibility';
import { evaluateBookingStatus, getMissingQuestions } from '@/lib/bookingStatus';
import { buildOpeningScript, buildMissingQuestionsText } from '@/lib/callScript';
import { buildLoadCsvExport } from '@/lib/export';
import { calculateLoadRate } from '@/lib/calculations';

test('detects box truck compatibility mismatches for weight, dimensions, equipment, and liftgate', () => {
  const boxTruck = DEFAULT_TRUCK_PROFILES.find((t) => t.id === 'truck-box-24')!;
  const draft = createEmptyLoadDraft(boxTruck, 'Alex');

  draft.loadBasics.equipmentRequired = 'dry_van';
  draft.loadBasics.requiredLengthFeet = 53;
  draft.freight.totalWeightLbs = 25000; // exceeds 10,000 lbs
  draft.freight.dimensions[0].lengthIn = 320; // exceeds 288"
  draft.loadBasics.hazmat = 'yes';

  const issues = checkTruckCompatibility(draft, boxTruck);
  const fields = issues.map((i) => i.field);

  assert.ok(fields.includes('Equipment'));
  assert.ok(fields.includes('Length'));
  assert.ok(fields.includes('Payload Weight'));
  assert.ok(fields.includes('Dimensions'));
  assert.ok(fields.includes('Hazmat'));
});

test('flags missing liftgate/pallet jack on dry van when load requires them', () => {
  const dryVan = DEFAULT_TRUCK_PROFILES.find((t) => t.id === 'truck-van-53')!;
  const draft = createEmptyLoadDraft(dryVan, 'Alex');
  draft.loadingChecklist.liftgateRequired = 'yes';
  draft.loadingChecklist.palletJackRequired = 'yes';

  const issues = checkTruckCompatibility(draft, dryVan);
  const fields = issues.map((i) => i.field);

  assert.ok(fields.includes('Liftgate'));
  assert.ok(fields.includes('Pallet Jack'));
});

test('booking status transitions cleanly from NOT READY -> READY FOR CARRIER APPROVAL -> APPROVED BY CARRIER', () => {
  const dryVan = DEFAULT_TRUCK_PROFILES.find((t) => t.id === 'truck-van-53')!;
  const draft = createEmptyLoadDraft(dryVan, 'Sam');

  // Initial draft is NOT READY
  let evalResult = evaluateBookingStatus(draft);
  assert.equal(evalResult.state, 'not_ready');
  assert.equal(evalResult.statusLabel, 'NOT READY — missing information');
  assert.equal(evalResult.canMarkBookedManually, false);

  // Fill required critical broker & load info
  draft.broker.companyName = 'Apex Freight Brokerage';
  draft.broker.verified = true;
  draft.freight.commodity = 'Canned Goods';
  draft.freight.totalWeightLbs = 38000;
  draft.stops[0].city = 'Indianapolis';
  draft.stops[0].state = 'IN';
  draft.stops[0].date = '2026-12-12';
  draft.stops[1].city = 'Nashville';
  draft.stops[1].state = 'TN';
  draft.stops[1].date = '2026-12-13';
  draft.miles.loadedMiles = 290;
  draft.rate.brokerBaseRate = 950;

  // Check pre-approval checklist items
  draft.bookingChecklist.loadStillAvailable = true;
  draft.bookingChecklist.equipmentMatches = true;
  draft.bookingChecklist.weightDimensionsFit = true;
  draft.bookingChecklist.commodityCompatible = true;
  draft.bookingChecklist.stopsDatesTimesConfirmed = true;
  draft.bookingChecklist.allStopsEntered = true;
  draft.bookingChecklist.loadingEquipmentConfirmed = true;
  draft.bookingChecklist.lumperAccessorialsClear = true;
  draft.bookingChecklist.brokerAuthorityChecked = true;
  draft.bookingChecklist.brokerCarrierPacketComplete = true;

  evalResult = evaluateBookingStatus(draft);
  assert.equal(evalResult.state, 'ready_for_carrier_approval');
  assert.equal(evalResult.statusLabel, 'READY FOR CARRIER APPROVAL');
  assert.equal(evalResult.canMarkBookedManually, false);

  // Carrier approves, before rate con received
  draft.bookingChecklist.carrierApprovedLoadAndRate = true;
  evalResult = evaluateBookingStatus(draft);
  assert.equal(evalResult.state, 'approved_by_carrier');
  assert.equal(
    evalResult.statusLabel,
    'APPROVED BY CARRIER — verify signed rate confirmation'
  );
  assert.equal(evalResult.canMarkBookedManually, false);

  // Rate confirmation received and verified
  draft.bookingChecklist.rateConfirmationReceived = true;
  draft.bookingChecklist.rateConfirmationMatches = true;
  evalResult = evaluateBookingStatus(draft);
  assert.equal(evalResult.canMarkBookedManually, true);
});

test('dynamic call script and missing questions reflect entered stops and fields', () => {
  const truck = DEFAULT_TRUCK_PROFILES[0];
  const draft = createEmptyLoadDraft(truck, 'Jordan');
  draft.broker.loadId = 'LD-9081';
  draft.stops[0].city = 'Chicago';
  draft.stops[0].state = 'IL';
  draft.stops[1].city = 'Detroit';
  draft.stops[1].state = 'MI';

  const script = buildOpeningScript(draft, truck);
  assert.ok(script.includes('Jordan'));
  assert.ok(script.includes('Midwest Express LLC'));
  assert.ok(script.includes('LD-9081'));
  assert.ok(script.includes('Chicago, IL'));
  assert.ok(script.includes('Detroit, MI'));

  const beforeMissing = getMissingQuestions(draft);
  assert.ok(beforeMissing.some((q) => q.id === 'broker-company'));

  draft.broker.companyName = 'Great Lakes Brokerage';
  const afterMissing = getMissingQuestions(draft);
  assert.ok(!afterMissing.some((q) => q.id === 'broker-company'));

  const missingText = buildMissingQuestionsText(draft);
  assert.ok(!missingText.includes('brokerage company name'));
});

test('supports multi-stop drafts and CSV export escaping', () => {
  const truck = DEFAULT_TRUCK_PROFILES[1];
  const draft = createEmptyLoadDraft(truck, 'Morgan');
  draft.broker.companyName = 'BlueLine, "Logistics" LLC';
  draft.stops.push(createDefaultStop('delivery'));
  assert.equal(draft.stops.length, 3);

  const calc = calculateLoadRate({
    deadheadToPickup: 20,
    loadedMiles: 300,
    emptyAfterDelivery: 30,
    extraRepositionMiles: 0,
    mileageConfirmed: true,
    brokerBaseRate: 1000,
    confirmedAdditionalCarrierPay: 0,
    lumperReimbursement: 150,
    carrierMinTargetPerTotalMile: 2.35,
    operatingCostPerMile: 1.65,
    fixedTripExpenses: 0,
    desiredMarginPercent: 15,
    negotiationBufferPercent: 5,
    marketLowPerLoadedMile: null,
    marketAvgPerLoadedMile: null,
    marketHighPerLoadedMile: null,
    marketSource: 'DAT',
    marketCheckedAt: '',
  });

  const csv = buildLoadCsvExport(draft, calc, truck);
  assert.ok(csv.includes('"BlueLine, ""Logistics"" LLC"'));
  assert.ok(csv.includes('Total Stops,3'));
});
