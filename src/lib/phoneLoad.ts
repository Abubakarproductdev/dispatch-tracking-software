/**
 * A load found on a load board or told on the phone: an empty form with nothing guessed,
 * and what must be filled in before it can be saved.
 */
import { createEmptyLoadDraft } from '@/lib/defaults';
import type { LoadDraft, LoadStop } from '@/types/load';
import type { LoadRecord } from '@/types/loadRecord';

/** The Call Desk form starts with a sample truck. Here everything starts unknown. */
export function blankPhoneLoad(): LoadDraft {
  const d = createEmptyLoadDraft(null);
  return {
    ...d,
    selectedTruckId: '',
    loadBasics: { ...d.loadBasics, equipmentRequired: 'other', requiredLengthFeet: null },
    stops: d.stops.map((s) => ({ ...s, timeZone: '' })),
    miles: { ...d.miles, currentTruckLocation: '', mileageSource: 'Other' },
    rate: { ...d.rate, marketSource: 'Other', carrierMinTargetPerTotalMile: null, operatingCostPerMile: null, negotiationBufferPercent: null },
  };
}

/** A saved load back in the form. Saving it again updates the same load. */
export function draftFromLoad(load: LoadRecord): LoadDraft {
  return { ...load.call, selectedTruckId: load.truckId ?? '', id: load.callDeskDraftId, createdAt: load.createdAt, updatedAt: load.updatedAt, selectedCarrierFilter: 'all' };
}

/** The few things a load cannot be saved without, by the id of their box. */
export function phoneLoadErrors(d: LoadDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!d.broker.companyName.trim()) errors.company = 'Enter the broker’s company name.';
  if (d.rate.brokerBaseRate !== null && d.rate.brokerBaseRate <= 0) errors.rate = 'Enter the rate, or leave it empty.';
  for (const s of d.stops) {
    if (!s.city.trim()) errors[`${s.id}-city`] = 'Enter the city.';
    if (!/^[A-Za-z]{2}$/.test(s.state.trim())) errors[`${s.id}-state`] = 'Enter two letters, like TX.';
    if (s.startTime && s.endTime && s.endTime < s.startTime) errors[`${s.id}-endTime`] = 'This is before the start time.';
  }
  const first = d.stops[0];
  const last = d.stops[d.stops.length - 1];
  if (first?.date && last?.date && last.date < first.date) errors[`${last.id}-date`] = 'This is before the pickup.';
  return errors;
}

/** Keeps pickups before deliveries when a stop is added. */
export function addStop(stops: LoadStop[], stop: LoadStop): LoadStop[] {
  if (stop.type === 'delivery') return [...stops, stop];
  const firstDelivery = stops.findIndex((s) => s.type === 'delivery');
  return firstDelivery < 0 ? [...stops, stop] : [...stops.slice(0, firstDelivery), stop, ...stops.slice(firstDelivery)];
}
