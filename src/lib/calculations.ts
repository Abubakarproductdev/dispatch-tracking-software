import type { MarketSource } from '@/types/load';

export interface RateCalculationInput {
  // Route miles
  deadheadToPickup: number | null;
  loadedMiles: number | null;
  emptyAfterDelivery: number | null;
  extraRepositionMiles: number | null;
  mileageConfirmed: boolean;

  // Broker offer & pass-throughs
  brokerBaseRate: number | null;
  confirmedAdditionalCarrierPay: number | null;
  lumperReimbursement: number | null;

  // Carrier targets & costs
  carrierMinTargetPerTotalMile: number | null;
  operatingCostPerMile: number | null;
  fixedTripExpenses: number | null;
  desiredMarginPercent: number | null; // e.g., 15 for 15% (must be >= 0 and < 100)
  negotiationBufferPercent: number | null; // e.g., 5 for 5%

  // Market reference (manual)
  marketLowPerLoadedMile: number | null;
  marketAvgPerLoadedMile: number | null;
  marketHighPerLoadedMile: number | null;
  marketSource: MarketSource;
  marketCheckedAt: string;
}

export type RateResultStatus =
  | 'below_target'
  | 'meets_target'
  | 'above_target'
  | 'incomplete';

export interface RateCalculationResult {
  // Miles
  deadheadToPickup: number;
  loadedMiles: number;
  emptyAfterDelivery: number;
  extraRepositionMiles: number;
  totalDeadheadMiles: number;
  totalMiles: number;
  mileageConfirmed: boolean;

  // Revenue (lumper reimbursement strictly excluded)
  hasOffer: boolean;
  brokerBaseRate: number;
  confirmedAdditionalCarrierPay: number;
  carrierRevenue: number;
  lumperReimbursementExcluded: number;

  // Per-mile metrics
  ratePerLoadedMile: number | null;
  effectiveRateAllMiles: number | null;

  // Floors & asks
  carrierTargetFloor: number | null;
  costBasedFloor: number | null;
  minimumRateToAccept: number | null;
  isMinimumReliable: boolean;
  recommendedOpeningAsk: number | null;
  offerGap: number | null;

  // Market benchmarks (manual only)
  hasMarketBenchmark: boolean;
  marketLowTotal: number | null;
  marketAvgTotal: number | null;
  marketHighTotal: number | null;

  // Classification & diagnostics
  resultStatus: RateResultStatus;
  resultLabel: string;
  warnings: string[];
  validationErrors: string[];
}

function cleanNonNegative(
  value: number | null | undefined,
  fieldLabel: string,
  validationErrors: string[]
): number {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return 0;
  }
  if (!Number.isFinite(value)) {
    validationErrors.push(`${fieldLabel} must be a finite number.`);
    return 0;
  }
  if (value < 0) {
    validationErrors.push(`${fieldLabel} cannot be negative.`);
    return 0;
  }
  return value;
}

function cleanPositiveNullable(
  value: number | null | undefined,
  fieldLabel: string,
  validationErrors: string[]
): number | null {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return null;
  }
  if (!Number.isFinite(value)) {
    validationErrors.push(`${fieldLabel} must be a finite number.`);
    return null;
  }
  if (value < 0) {
    validationErrors.push(`${fieldLabel} cannot be negative.`);
    return null;
  }
  return value;
}

export function roundCurrency(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return '—';
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatRatePerMile(rate: number | null | undefined): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) {
    return '—';
  }
  return `${formatCurrency(rate)}/mi`;
}

export function calculateLoadRate(
  input: RateCalculationInput
): RateCalculationResult {
  const validationErrors: string[] = [];
  const warnings: string[] = [];

  // 1. Sanitize miles
  const deadheadToPickup = cleanNonNegative(
    input.deadheadToPickup,
    'Deadhead to pickup',
    validationErrors
  );
  const loadedMiles = cleanNonNegative(
    input.loadedMiles,
    'Loaded miles',
    validationErrors
  );
  const emptyAfterDelivery = cleanNonNegative(
    input.emptyAfterDelivery,
    'Empty miles after delivery',
    validationErrors
  );
  const extraRepositionMiles = cleanNonNegative(
    input.extraRepositionMiles,
    'Extra repositioning miles',
    validationErrors
  );

  const totalDeadheadMiles =
    deadheadToPickup + emptyAfterDelivery + extraRepositionMiles;
  const totalMiles = totalDeadheadMiles + loadedMiles;

  if (totalMiles <= 0) {
    warnings.push(
      'Enter route miles from DAT or a trusted route tool to compute per-mile rates and floors.'
    );
  } else if (!input.mileageConfirmed) {
    warnings.push(
      'Mileage is not marked confirmed yet. Verify route miles before quoting or accepting.'
    );
  }

  // 2. Sanitize offer & strictly exclude lumper reimbursement from carrierRevenue
  const hasBaseRate =
    input.brokerBaseRate !== null &&
    input.brokerBaseRate !== undefined &&
    Number.isFinite(input.brokerBaseRate);
  const hasAdditionalPay =
    input.confirmedAdditionalCarrierPay !== null &&
    input.confirmedAdditionalCarrierPay !== undefined &&
    Number.isFinite(input.confirmedAdditionalCarrierPay);

  const brokerBaseRate = cleanNonNegative(
    input.brokerBaseRate,
    'Broker offered base rate',
    validationErrors
  );
  const confirmedAdditionalCarrierPay = cleanNonNegative(
    input.confirmedAdditionalCarrierPay,
    'Confirmed additional carrier pay',
    validationErrors
  );
  const lumperReimbursementExcluded = cleanNonNegative(
    input.lumperReimbursement,
    'Lumper reimbursement',
    validationErrors
  );

  const hasOffer = hasBaseRate || hasAdditionalPay;
  const carrierRevenue = roundCurrency(
    brokerBaseRate + confirmedAdditionalCarrierPay
  );

  // 3. Per-mile effective rates
  const ratePerLoadedMile =
    hasOffer && loadedMiles > 0
      ? roundCurrency(carrierRevenue / loadedMiles)
      : null;

  const effectiveRateAllMiles =
    hasOffer && totalMiles > 0
      ? roundCurrency(carrierRevenue / totalMiles)
      : null;

  // 4. Carrier target floor & cost-based floor
  const targetPerMile = cleanPositiveNullable(
    input.carrierMinTargetPerTotalMile,
    'Carrier minimum target ($/mile)',
    validationErrors
  );
  const operatingCostPerMile = cleanPositiveNullable(
    input.operatingCostPerMile,
    'Operating cost ($/mile)',
    validationErrors
  );
  const fixedTripExpenses = cleanNonNegative(
    input.fixedTripExpenses,
    'Fixed trip expenses',
    validationErrors
  );

  let desiredMarginPercent: number | null = null;
  if (
    input.desiredMarginPercent !== null &&
    input.desiredMarginPercent !== undefined &&
    !Number.isNaN(input.desiredMarginPercent)
  ) {
    if (!Number.isFinite(input.desiredMarginPercent)) {
      validationErrors.push('Desired operating margin must be a valid number.');
    } else if (input.desiredMarginPercent < 0) {
      validationErrors.push('Desired operating margin cannot be negative.');
    } else if (input.desiredMarginPercent >= 100) {
      validationErrors.push(
        'Desired operating margin must be less than 100%.'
      );
    } else {
      desiredMarginPercent = input.desiredMarginPercent;
    }
  }

  let negotiationBufferPercent = 0;
  if (
    input.negotiationBufferPercent !== null &&
    input.negotiationBufferPercent !== undefined &&
    !Number.isNaN(input.negotiationBufferPercent)
  ) {
    if (!Number.isFinite(input.negotiationBufferPercent)) {
      validationErrors.push('Negotiation buffer must be a valid number.');
    } else if (input.negotiationBufferPercent < 0) {
      validationErrors.push('Negotiation buffer cannot be negative.');
    } else {
      negotiationBufferPercent = input.negotiationBufferPercent;
    }
  }

  const carrierTargetFloor =
    totalMiles > 0 && targetPerMile !== null && targetPerMile > 0
      ? roundCurrency(totalMiles * targetPerMile)
      : null;

  const marginInvalid =
    input.desiredMarginPercent !== null &&
    input.desiredMarginPercent !== undefined &&
    (input.desiredMarginPercent >= 100 || input.desiredMarginPercent < 0);

  let costBasedFloor: number | null = null;
  const hasCostInputs =
    (operatingCostPerMile !== null && operatingCostPerMile > 0) ||
    fixedTripExpenses > 0;

  if (!marginInvalid && totalMiles > 0 && hasCostInputs) {
    const rawCost =
      totalMiles * (operatingCostPerMile ?? 0) + fixedTripExpenses;
    const marginDecimal = (desiredMarginPercent ?? 0) / 100;
    costBasedFloor = roundCurrency(rawCost / (1 - marginDecimal));
  }

  // Minimum rate to accept: max of carrier target floor and cost-based floor
  let minimumRateToAccept: number | null = null;
  if (carrierTargetFloor !== null && costBasedFloor !== null) {
    minimumRateToAccept = Math.max(carrierTargetFloor, costBasedFloor);
  } else if (carrierTargetFloor !== null) {
    minimumRateToAccept = carrierTargetFloor;
  } else if (costBasedFloor !== null) {
    minimumRateToAccept = costBasedFloor;
  }

  // Spec rule: "If total miles or carrier target is missing, do not show a suggested minimum as if reliable."
  const isMinimumReliable =
    totalMiles > 0 && targetPerMile !== null && targetPerMile > 0;

  if (totalMiles > 0 && (targetPerMile === null || targetPerMile <= 0)) {
    warnings.push(
      'Carrier minimum target ($/total mile) is missing — minimum floor cannot be treated as reliable.'
    );
  }

  // 5. Market benchmark (manual input only)
  const marketLowRate = cleanPositiveNullable(
    input.marketLowPerLoadedMile,
    'Market low rate ($/mile)',
    validationErrors
  );
  const marketAvgRate = cleanPositiveNullable(
    input.marketAvgPerLoadedMile,
    'Market average rate ($/mile)',
    validationErrors
  );
  const marketHighRate = cleanPositiveNullable(
    input.marketHighPerLoadedMile,
    'Market high rate ($/mile)',
    validationErrors
  );

  const hasMarketBenchmark =
    (marketLowRate !== null && marketLowRate > 0) ||
    (marketAvgRate !== null && marketAvgRate > 0) ||
    (marketHighRate !== null && marketHighRate > 0);

  const marketLowTotal =
    loadedMiles > 0 && marketLowRate !== null && marketLowRate > 0
      ? roundCurrency(marketLowRate * loadedMiles)
      : null;
  const marketAvgTotal =
    loadedMiles > 0 && marketAvgRate !== null && marketAvgRate > 0
      ? roundCurrency(marketAvgRate * loadedMiles)
      : null;
  const marketHighTotal =
    loadedMiles > 0 && marketHighRate !== null && marketHighRate > 0
      ? roundCurrency(marketHighRate * loadedMiles)
      : null;

  // 6. Recommended opening ask
  let recommendedOpeningAsk: number | null = null;
  if (minimumRateToAccept !== null) {
    const askAnchor =
      marketAvgTotal !== null
        ? Math.max(minimumRateToAccept, marketAvgTotal)
        : minimumRateToAccept;
    recommendedOpeningAsk = roundCurrency(
      askAnchor * (1 + negotiationBufferPercent / 100)
    );
  }

  // 7. Offer gap & result label
  const offerGap =
    hasOffer && minimumRateToAccept !== null
      ? roundCurrency(carrierRevenue - minimumRateToAccept)
      : null;

  let resultStatus: RateResultStatus = 'incomplete';
  let resultLabel = 'Enter miles, target rate, and broker offer to evaluate';

  if (totalMiles <= 0 || minimumRateToAccept === null) {
    resultStatus = 'incomplete';
    resultLabel = 'Incomplete — enter total miles and carrier target rate';
  } else if (!hasOffer) {
    resultStatus = 'incomplete';
    resultLabel = 'Enter broker offered rate to compare against floor';
  } else if (offerGap !== null && offerGap < 0) {
    resultStatus = 'below_target';
    resultLabel = 'Below target — negotiate or reject';
  } else if (carrierRevenue >= roundCurrency(minimumRateToAccept * 1.05)) {
    resultStatus = 'above_target';
    resultLabel = 'Above target — still complete all checks';
  } else {
    resultStatus = 'meets_target';
    resultLabel = 'Meets target — review other conditions';
  }

  return {
    deadheadToPickup,
    loadedMiles,
    emptyAfterDelivery,
    extraRepositionMiles,
    totalDeadheadMiles,
    totalMiles,
    mileageConfirmed: input.mileageConfirmed,
    hasOffer,
    brokerBaseRate,
    confirmedAdditionalCarrierPay,
    carrierRevenue,
    lumperReimbursementExcluded,
    ratePerLoadedMile,
    effectiveRateAllMiles,
    carrierTargetFloor,
    costBasedFloor,
    minimumRateToAccept,
    isMinimumReliable,
    recommendedOpeningAsk,
    offerGap,
    hasMarketBenchmark,
    marketLowTotal,
    marketAvgTotal,
    marketHighTotal,
    resultStatus,
    resultLabel,
    warnings,
    validationErrors,
  };
}
