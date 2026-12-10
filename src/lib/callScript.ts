import type { LoadDraft, TruckProfile } from '@/types/load';
import type { RateCalculationResult } from './calculations';
import { formatCurrency, formatRatePerMile } from './calculations';
import { EQUIPMENT_LABELS } from './defaults';
import { getMissingQuestions } from './bookingStatus';

function formatStopLocation(stop: LoadDraft['stops'][number] | undefined): string {
  if (!stop) return '[city, state]';
  const cityState = [stop.city.trim(), stop.state.trim()].filter(Boolean).join(', ');
  return cityState || '[city, state]';
}

export function buildOpeningScript(
  draft: LoadDraft,
  truck: TruckProfile | null
): string {
  const dispatcher = draft.dispatcherName.trim() || '[dispatcher name]';
  const carrier = truck?.carrierName.trim() || '[carrier name]';
  const loadId = draft.broker.loadId.trim() || '[load ID]';
  const firstPickup = draft.stops.find((s) => s.type === 'pickup') ?? draft.stops[0];
  const lastDelivery =
    [...draft.stops].reverse().find((s) => s.type === 'delivery') ??
    draft.stops[draft.stops.length - 1];

  const origin = formatStopLocation(firstPickup);
  const destination = formatStopLocation(lastDelivery);

  return `Hi, this is ${dispatcher}, calling on behalf of ${carrier}. I'm calling about load ${loadId} from ${origin} to ${destination}. Is it still available? I have a few questions about the freight, pickup and delivery times, equipment, and payment.`;
}

export function buildMissingQuestionsText(draft: LoadDraft): string {
  const missing = getMissingQuestions(draft);
  if (missing.length === 0) {
    return 'All key load-call questions are answered.';
  }
  return missing
    .map((item, idx) => `${idx + 1}. ${item.brokerQuestion}`)
    .join('\n');
}

export function buildNegotiationAskText(
  draft: LoadDraft,
  calc: RateCalculationResult,
  truck: TruckProfile | null
): string {
  const firstPickup = draft.stops.find((s) => s.type === 'pickup') ?? draft.stops[0];
  const lastDelivery =
    [...draft.stops].reverse().find((s) => s.type === 'delivery') ??
    draft.stops[draft.stops.length - 1];
  const lane = `${formatStopLocation(firstPickup)} to ${formatStopLocation(lastDelivery)}`;
  const equip = truck
    ? `${truck.lengthFeet ? `${truck.lengthFeet}ft ` : ''}${EQUIPMENT_LABELS[truck.equipment]}`
    : EQUIPMENT_LABELS[draft.loadBasics.equipmentRequired];

  if (calc.recommendedOpeningAsk === null || calc.totalMiles <= 0) {
    return `For ${lane} (${equip}), please enter route miles and carrier target $/mile to generate a negotiation ask.`;
  }

  const ask = formatCurrency(calc.recommendedOpeningAsk);
  const floor = formatCurrency(calc.minimumRateToAccept);
  const milesPart = `${calc.totalMiles.toLocaleString()} total truck miles (${calc.loadedMiles.toLocaleString()} loaded + ${calc.totalDeadheadMiles.toLocaleString()} deadhead)`;

  const offerPart = calc.hasOffer
    ? ` Current broker offer is ${formatCurrency(calc.carrierRevenue)} (${formatRatePerMile(calc.effectiveRateAllMiles)} all miles).`
    : '';

  return `Lane: ${lane} | Equipment: ${equip} | Miles: ${milesPart}.${offerPart}\nSuggested opening ask (to broker): ${ask} all-in (plus any agreed lumper/accessorials in writing).\nInternal carrier minimum floor (do NOT share unless needed; carrier approval required): ${floor}.`;
}

export function buildLoadSummaryText(
  draft: LoadDraft,
  calc: RateCalculationResult,
  truck: TruckProfile | null
): string {
  const lines: string[] = [];
  lines.push('=== LOADCALL DESK — LOAD SUMMARY ===');
  lines.push(`Carrier / Truck: ${truck ? `${truck.carrierName} — ${truck.truckLabel}` : 'Not selected'}`);
  lines.push(
    `Broker: ${draft.broker.companyName || '—'} | Contact: ${draft.broker.contactName || '—'} | Phone: ${draft.broker.phone || '—'} | MC: ${draft.broker.mcNumber || '—'}`
  );
  lines.push(
    `Load ID: ${draft.broker.loadId || '—'} | Verified: ${draft.broker.verified ? `Yes (${draft.broker.verificationSourceDate || 'date n/a'})` : 'No'}`
  );
  lines.push(
    `Equipment: ${EQUIPMENT_LABELS[draft.loadBasics.equipmentRequired]} (${draft.loadBasics.requiredLengthFeet ?? '—'} ft) | Load Type: ${draft.loadBasics.loadType.toUpperCase()} | Hazmat: ${draft.loadBasics.hazmat.toUpperCase()}`
  );
  lines.push(
    `Freight: ${draft.freight.commodity || '—'} | Weight: ${draft.freight.totalWeightLbs ? `${draft.freight.totalWeightLbs.toLocaleString()} lbs` : '—'} | Pallets: ${draft.freight.pallets ?? '—'} | Pieces: ${draft.freight.pieces ?? '—'}`
  );

  lines.push('--- Stops ---');
  draft.stops.forEach((s, idx) => {
    lines.push(
      `${idx + 1}. [${s.type.toUpperCase()}] ${s.facilityName || 'Facility n/a'} — ${[s.streetAddress, s.city, s.state, s.zip].filter(Boolean).join(', ') || 'Address n/a'} | ${s.date || 'Date n/a'} ${s.startTime || ''}${s.endTime ? `-${s.endTime}` : ''} ${s.timeZone} | Appt: ${s.appointmentConfirmed.toUpperCase()} | Ref: ${s.referenceNumber || '—'}`
    );
  });

  lines.push('--- Miles & Rate (Carrier Approval Required Before Booking) ---');
  lines.push(
    `Miles (${draft.miles.mileageSource}${draft.miles.mileageConfirmed ? ', Confirmed' : ', Unconfirmed'}): Loaded ${calc.loadedMiles} mi | Deadhead ${calc.totalDeadheadMiles} mi | Total ${calc.totalMiles} mi`
  );
  lines.push(
    `Broker Offer (Carrier Revenue): ${formatCurrency(calc.carrierRevenue)} (${formatRatePerMile(calc.ratePerLoadedMile)} loaded | ${formatRatePerMile(calc.effectiveRateAllMiles)} all miles)`
  );
  lines.push(
    `Lumper Reimbursement (excluded from revenue): ${formatCurrency(calc.lumperReimbursementExcluded)} | Expected: ${draft.lumper.expected.toUpperCase()}`
  );
  lines.push(
    `Minimum Floor: ${formatCurrency(calc.minimumRateToAccept)} | Suggested Ask: ${formatCurrency(calc.recommendedOpeningAsk)} | Status: ${calc.resultLabel}`
  );
  if (draft.callNotes.trim()) {
    lines.push(`Notes: ${draft.callNotes.trim()}`);
  }
  return lines.join('\n');
}
