import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateLoadRate,
  type RateCalculationInput,
} from '@/lib/calculations';

function baseInput(
  overrides: Partial<RateCalculationInput> = {}
): RateCalculationInput {
  return {
    deadheadToPickup: 40,
    loadedMiles: 300,
    emptyAfterDelivery: 60,
    extraRepositionMiles: 0,
    mileageConfirmed: true,
    brokerBaseRate: 1000,
    confirmedAdditionalCarrierPay: 0,
    lumperReimbursement: 0,
    carrierMinTargetPerTotalMile: 2.0,
    operatingCostPerMile: null,
    fixedTripExpenses: null,
    desiredMarginPercent: null,
    negotiationBufferPercent: 5,
    marketLowPerLoadedMile: null,
    marketAvgPerLoadedMile: null,
    marketHighPerLoadedMile: null,
    marketSource: 'DAT',
    marketCheckedAt: '',
    ...overrides,
  };
}

test('computes multi-leg miles, per-loaded-mile, and all-mile rates accurately', () => {
  const res = calculateLoadRate(
    baseInput({
      deadheadToPickup: 35,
      loadedMiles: 400,
      emptyAfterDelivery: 50,
      extraRepositionMiles: 15,
      brokerBaseRate: 1200,
      confirmedAdditionalCarrierPay: 100,
      carrierMinTargetPerTotalMile: 2.2,
    })
  );

  assert.equal(res.totalDeadheadMiles, 100);
  assert.equal(res.loadedMiles, 400);
  assert.equal(res.totalMiles, 500);
  assert.equal(res.carrierRevenue, 1300);
  assert.equal(res.ratePerLoadedMile, 3.25);
  assert.equal(res.effectiveRateAllMiles, 2.6);
  assert.equal(res.carrierTargetFloor, 1100);
  assert.equal(res.minimumRateToAccept, 1100);
  assert.equal(res.isMinimumReliable, true);
  assert.equal(res.recommendedOpeningAsk, 1155); // 1100 * 1.05
  assert.equal(res.offerGap, 200);
  assert.equal(res.resultStatus, 'above_target');
  assert.equal(res.resultLabel, 'Above target — still complete all checks');
});

test('strictly excludes lumper reimbursement from carrier revenue and rates', () => {
  const res = calculateLoadRate(
    baseInput({
      deadheadToPickup: 0,
      loadedMiles: 200,
      emptyAfterDelivery: 0,
      brokerBaseRate: 500,
      confirmedAdditionalCarrierPay: 50,
      lumperReimbursement: 250,
      carrierMinTargetPerTotalMile: 2.5,
    })
  );

  assert.equal(res.carrierRevenue, 550);
  assert.equal(res.lumperReimbursementExcluded, 250);
  assert.equal(res.ratePerLoadedMile, 2.75);
  assert.equal(res.effectiveRateAllMiles, 2.75);
});

test('handles zero miles cleanly without division by zero', () => {
  const res = calculateLoadRate(
    baseInput({
      deadheadToPickup: 0,
      loadedMiles: 0,
      emptyAfterDelivery: 0,
      extraRepositionMiles: 0,
      brokerBaseRate: 800,
    })
  );

  assert.equal(res.totalMiles, 0);
  assert.equal(res.ratePerLoadedMile, null);
  assert.equal(res.effectiveRateAllMiles, null);
  assert.equal(res.minimumRateToAccept, null);
  assert.equal(res.isMinimumReliable, false);
  assert.equal(res.resultStatus, 'incomplete');
});

test('marks minimum floor unreliable when carrier target is missing', () => {
  const res = calculateLoadRate(
    baseInput({
      carrierMinTargetPerTotalMile: null,
      operatingCostPerMile: 1.5,
      fixedTripExpenses: 50,
      desiredMarginPercent: 20,
    })
  );

  // totalMiles = 400; cost = (400 * 1.5 + 50) / 0.8 = 812.50
  assert.equal(res.costBasedFloor, 812.5);
  assert.equal(res.carrierTargetFloor, null);
  assert.equal(res.minimumRateToAccept, 812.5);
  assert.equal(res.isMinimumReliable, false);
  assert.ok(
    res.warnings.some((w) => w.includes('Carrier minimum target'))
  );
});

test('rejects margin >= 100% and negative margin with validation errors', () => {
  const res100 = calculateLoadRate(
    baseInput({
      operatingCostPerMile: 1.5,
      desiredMarginPercent: 100,
    })
  );
  assert.equal(res100.costBasedFloor, null);
  assert.ok(
    res100.validationErrors.some((e) => e.includes('less than 100%'))
  );

  const resOver = calculateLoadRate(
    baseInput({
      operatingCostPerMile: 1.5,
      desiredMarginPercent: 115,
    })
  );
  assert.equal(resOver.costBasedFloor, null);
  assert.ok(
    resOver.validationErrors.some((e) => e.includes('less than 100%'))
  );

  const resNeg = calculateLoadRate(
    baseInput({
      operatingCostPerMile: 1.5,
      desiredMarginPercent: -5,
    })
  );
  assert.equal(resNeg.costBasedFloor, null);
  assert.ok(
    resNeg.validationErrors.some((e) => e.includes('cannot be negative'))
  );
});

test('sanitizes negative and non-finite inputs with validation messages', () => {
  const res = calculateLoadRate(
    baseInput({
      deadheadToPickup: -25,
      loadedMiles: 200,
      emptyAfterDelivery: 0,
      brokerBaseRate: -100,
      negotiationBufferPercent: Number.POSITIVE_INFINITY,
    })
  );

  assert.equal(res.deadheadToPickup, 0);
  assert.equal(res.brokerBaseRate, 0);
  assert.ok(res.validationErrors.length >= 3);
});

test('uses max(minimumFloor, marketAvgTotal) for recommended opening ask', () => {
  const res = calculateLoadRate(
    baseInput({
      deadheadToPickup: 0,
      loadedMiles: 500,
      emptyAfterDelivery: 0,
      carrierMinTargetPerTotalMile: 2.0, // floor = $1000
      marketAvgPerLoadedMile: 2.6, // market total = $1300
      negotiationBufferPercent: 5,
      brokerBaseRate: 950,
    })
  );

  assert.equal(res.minimumRateToAccept, 1000);
  assert.equal(res.marketAvgTotal, 1300);
  assert.equal(res.recommendedOpeningAsk, 1365); // 1300 * 1.05
  assert.equal(res.offerGap, -50);
  assert.equal(res.resultStatus, 'below_target');
  assert.equal(res.resultLabel, 'Below target — negotiate or reject');
});

test('classifies meets_target when offer is between 100% and <105% of floor', () => {
  const res = calculateLoadRate(
    baseInput({
      deadheadToPickup: 0,
      loadedMiles: 500,
      emptyAfterDelivery: 0,
      carrierMinTargetPerTotalMile: 2.0, // floor = $1000
      brokerBaseRate: 1020, // +2%
    })
  );

  assert.equal(res.resultStatus, 'meets_target');
  assert.equal(res.resultLabel, 'Meets target — review other conditions');
});
