import type { LoadDraft, TruckProfile } from '@/types/load';
import type { RateCalculationResult } from './calculations';
import { formatCurrency } from './calculations';
import { EQUIPMENT_LABELS } from './defaults';

function csvEscape(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildLoadJsonExport(
  draft: LoadDraft,
  calc: RateCalculationResult,
  truck: TruckProfile | null
): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      disclaimer:
        'LoadCall Desk export. Decision aid only. Carrier approval required before booking.',
      truckProfile: truck,
      loadDraft: draft,
      calculatedRates: calc,
    },
    null,
    2
  );
}

export function buildLoadCsvExport(
  draft: LoadDraft,
  calc: RateCalculationResult,
  truck: TruckProfile | null
): string {
  const firstPickup = draft.stops.find((s) => s.type === 'pickup');
  const lastDelivery = [...draft.stops].reverse().find((s) => s.type === 'delivery');

  const rows: Array<[string, string | number | boolean | null | undefined]> = [
    ['Exported At', new Date().toISOString()],
    ['Load ID', draft.broker.loadId],
    ['Broker Company', draft.broker.companyName],
    ['Broker Contact', draft.broker.contactName],
    ['Broker Phone', draft.broker.phone],
    ['Broker Email', draft.broker.email],
    ['Broker MC / ID', draft.broker.mcNumber],
    ['Broker Verified', draft.broker.verified ? 'Yes' : 'No'],
    ['Verification Source/Date', draft.broker.verificationSourceDate],
    ['Carrier Name', truck?.carrierName ?? ''],
    ['Truck Label', truck?.truckLabel ?? ''],
    ['Equipment Required', EQUIPMENT_LABELS[draft.loadBasics.equipmentRequired]],
    ['Required Length (ft)', draft.loadBasics.requiredLengthFeet],
    ['Load Type', draft.loadBasics.loadType],
    ['Hazmat', draft.loadBasics.hazmat],
    ['Commodity', draft.freight.commodity],
    ['Total Weight (lbs)', draft.freight.totalWeightLbs],
    ['Pallets', draft.freight.pallets],
    ['Pieces', draft.freight.pieces],
    [
      'Origin',
      firstPickup ? `${firstPickup.city}, ${firstPickup.state} ${firstPickup.zip}` : '',
    ],
    ['Origin Date', firstPickup?.date ?? ''],
    [
      'Destination',
      lastDelivery ? `${lastDelivery.city}, ${lastDelivery.state} ${lastDelivery.zip}` : '',
    ],
    ['Destination Date', lastDelivery?.date ?? ''],
    ['Total Stops', draft.stops.length],
    ['Deadhead to Pickup (mi)', calc.deadheadToPickup],
    ['Loaded Miles (mi)', calc.loadedMiles],
    ['Empty After Delivery (mi)', calc.emptyAfterDelivery],
    ['Extra Reposition Miles (mi)', calc.extraRepositionMiles],
    ['Total Truck Miles (mi)', calc.totalMiles],
    ['Mileage Source', draft.miles.mileageSource],
    ['Mileage Confirmed', draft.miles.mileageConfirmed ? 'Yes' : 'No'],
    ['Broker Offered Base Rate', formatCurrency(calc.brokerBaseRate)],
    ['Confirmed Additional Carrier Pay', formatCurrency(calc.confirmedAdditionalCarrierPay)],
    ['Carrier Revenue Total', formatCurrency(calc.carrierRevenue)],
    ['Lumper Reimbursement (Excluded)', formatCurrency(calc.lumperReimbursementExcluded)],
    ['Rate per Loaded Mile', calc.ratePerLoadedMile ?? ''],
    ['Effective Rate All Miles', calc.effectiveRateAllMiles ?? ''],
    ['Minimum Floor', calc.minimumRateToAccept ?? ''],
    ['Suggested Opening Ask', calc.recommendedOpeningAsk ?? ''],
    ['Offer Gap vs Floor', calc.offerGap ?? ''],
    ['Rate Result', calc.resultLabel],
    ['Market Source', draft.rate.marketSource],
    ['Market Checked At', draft.rate.marketCheckedAt],
    ['Market Avg $/Loaded Mi', draft.rate.marketAvgPerLoadedMile ?? ''],
    ['Lumper Expected', draft.lumper.expected],
    ['Lumper Who Pays First', draft.lumper.whoPaysFirst],
    ['Carrier Approved', draft.bookingChecklist.carrierApprovedLoadAndRate ? 'Yes' : 'No'],
    ['Manually Marked Booked', draft.bookingChecklist.manuallyMarkedBooked ? 'Yes' : 'No'],
    ['Call Notes', draft.callNotes],
  ];

  const header = 'Field,Value';
  const body = rows.map(([k, v]) => `${csvEscape(k)},${csvEscape(v)}`).join('\n');
  return `${header}\n${body}\n`;
}

export function downloadTextFile(
  content: string,
  filename: string,
  mimeType: string
): void {
  if (typeof window === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
