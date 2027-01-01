/** What a load is made of, and the few facts every step reads from it. Pure. */
import { createId, emptyCall } from '@/lib/defaults';
import { readPlace } from '@/lib/places';
import { addressOf, tripKey, typedLocation } from '@/lib/routing/trip';
import type { LoadFlow } from '@/types/flow';
import type { LoadStop } from '@/types/load';
import type { CallDetails, LoadFields, LoadStage, RouteOption } from '@/types/loadRecord';
import type { TripRoute } from '@/types/trip';

export const LOAD_STAGES: { id: LoadStage; label: string }[] = [
  { id: 'found', label: 'Found' },
  { id: 'waiting_carrier_ok', label: 'Ready to call' },
  { id: 'broker_setup', label: 'Booked: carrier packet' },
  { id: 'rc_check', label: 'Booked: rate confirmation' },
  { id: 'booked', label: 'RC signed' },
  { id: 'driver_sheet_sent', label: 'Driver sheet sent' },
  { id: 'going_to_pickup', label: 'Going to pickup' },
  { id: 'loaded', label: 'Loaded (BOL check)' },
  { id: 'in_transit', label: 'In transit' },
  { id: 'delivered', label: 'Delivered (POD)' },
  { id: 'invoiced', label: 'Invoiced' },
  { id: 'paid', label: 'Paid / Closed' },
];

export const EXCEPTION_STAGES: { id: LoadStage; label: string }[] = [
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'carrier_rejected', label: 'Carrier rejected' },
  { id: 'tonu', label: 'TONU (truck ordered, not used)' },
  { id: 'problem', label: 'Problem open' },
];

export function stageLabel(stage: LoadStage): string {
  return [...LOAD_STAGES, ...EXCEPTION_STAGES].find((s) => s.id === stage)?.label ?? stage;
}

/** Where a load can be, for the picker in Step 8. */
export const SIMPLE_STAGES: { id: LoadStage; label: string }[] = [
  { id: 'found', label: 'Looking at it' }, { id: 'waiting_carrier_ok', label: 'Talking to the broker' }, { id: 'broker_setup', label: 'Agreed, carrier setup' }, { id: 'rc_check', label: 'Checking the rate confirmation' },
  { id: 'booked', label: 'Booked' }, { id: 'driver_sheet_sent', label: 'Dispatched' }, { id: 'loaded', label: 'Loaded' }, { id: 'delivered', label: 'Delivered' }, { id: 'cancelled', label: 'Cancelled' },
];

/** "MC-123456", "mc 123456" and "123456" are all the same MC number. */
export const normalizeMc = (mc: string): string => mc.replace(/\D/g, '').replace(/^0+/, '');
/** "XYZ Logistics, LLC" and "xyz logistics llc" are the same name. */
export const normalizeName = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '');

export const emptyFlow = (): LoadFlow => ({
  movedTo: '', postedRate: null, rateAgreedAt: null, tolls: null, layover: 'unknown', layoverPay: null, extraStopPay: null, otherCosts: null, driveHoursLeft: null,
  routeKey: '', places: {}, home: null, answers: {}, driver: { answer: null, notes: '', at: null }, packet: { sendTo: '', notes: '' }, rc: {}, rcNotes: '', driverNotes: '', ai: null,
});

export function emptyLoad(): LoadFields {
  return {
    stage: 'found', brokerLoadNumber: '', brokerId: null, brokerName: '', carrierId: null, carrierName: '', truckId: null, truckLabel: '', driverId: null, dispatcherName: '', callDeskDraftId: createId('load'),
    call: emptyCall(), checks: {}, timeline: [], stageBeforeException: null, carrierApproval: null, rcCheck: null, driverSheet: null, routeCheck: null, tracking: null, tasks: {}, hos: null, routePlan: null,
    bookingOverrides: {}, closing: null, plan: null, flow: emptyFlow(),
  };
}

/** Fills in what loads from before do not have, so every step can read every load. */
export function withLoadDefaults<L extends Partial<LoadFields>>(saved: L): L & LoadFields {
  const base = emptyLoad();
  const call = { ...base.call, ...saved.call };
  const nested = ['broker', 'firstQuestions', 'loadBasics', 'freight', 'miles', 'loadingChecklist', 'lumper', 'accessorials', 'tracking', 'rate', 'bookingChecklist', 'terms'] as const;
  for (const key of nested) (call as Record<string, unknown>)[key] = { ...base.call[key], ...saved.call?.[key] };
  if (!Array.isArray(call.stops) || !call.stops.length) call.stops = base.call.stops;
  // Older loads could start with an example town. That is not where the truck is.
  if (!saved.flow) call.miles.currentTruckLocation = typedLocation(call.miles.currentTruckLocation ?? '');
  const known = Object.fromEntries(Object.entries(saved).filter(([, v]) => v !== undefined));
  return { ...base, ...known, call, flow: { ...emptyFlow(), ...saved.flow } } as L & LoadFields;
}

type HasCall = { call: Pick<CallDetails, 'stops'> };
/** The truck still has to pick these up. */
export const NOT_LOADED_YET: LoadStage[] = ['found', 'waiting_carrier_ok', 'broker_setup', 'rc_check', 'booked', 'driver_sheet_sent', 'going_to_pickup'];
type HasRoute = Pick<LoadFields, 'call' | 'plan' | 'flow'>;

export const pickupsOf = (l: HasCall): LoadStop[] => l.call.stops.filter((s) => s.type === 'pickup');
export const firstPickup = (l: HasCall): LoadStop | undefined => pickupsOf(l)[0] ?? l.call.stops[0];
export const lastDelivery = (l: HasCall): LoadStop | undefined => [...l.call.stops].reverse().find((s) => s.type === 'delivery');
export const cityOf = (s: Pick<LoadStop, 'city' | 'state'> | undefined): string => (s ? [s.city.trim(), s.state.trim().toUpperCase()].filter(Boolean).join(', ') : '');
export const stopAddress = (s: LoadStop): string => addressOf({ address: s.streetAddress, city: s.city, state: s.state, zip: s.zip });

/** Short route text like "Chicago, IL → Dallas, TX". */
export const routeSummary = (call: Pick<CallDetails, 'stops'>): string => `${cityOf(firstPickup({ call })) || 'Unknown'} → ${cityOf(lastDelivery({ call })) || 'Unknown'}`;

export function loadName(l: Pick<LoadFields, 'call' | 'brokerLoadNumber'>): string {
  const [from, to] = [cityOf(firstPickup(l)), cityOf(lastDelivery(l))];
  return [l.brokerLoadNumber.trim() || 'No number', from || to ? `${from || '?'} to ${to || '?'}` : ''].filter(Boolean).join(', ');
}

// ---------------------------------------------------------------------------
// Miles and the route
// ---------------------------------------------------------------------------

/** Changes when a place of the trip changes. Times are not in it: they do not change the miles. */
export const placesKey = (l: Pick<LoadFields, 'call'>): string => JSON.stringify([l.call.miles.currentTruckLocation, ...l.call.stops.map(stopAddress)].map((x) => x.trim().toLowerCase()));

const fromMap = (l: HasRoute) => l.call.miles.mileageSource === 'Route map';
/** The way home belongs to this delivery town and this home. */
export const homeKey = (l: HasCall, homeBase: string): string => { const drop = lastDelivery(l); return `${cityOf(drop) || (drop ? stopAddress(drop) : '')} > ${homeBase.trim()}`.toLowerCase(); };
/** The towns of a places key. A street typed on the call must not wipe the miles between the same towns. */
export const towns = (key: string) => (JSON.parse(key) as string[]).map((x) => { const p = readPlace(x); return p.state ? `${p.city}, ${p.state}` : x; }).join(' > ');
/** The towns changed after the route was worked out, so its miles and tolls belong to another trip. */
const moved = (l: HasRoute): boolean => Boolean(l.plan?.trip) && (l.flow?.routeKey ? towns(l.flow.routeKey) !== towns(placesKey(l)) : !timesFit(l));
/** Then the miles of the map no longer count. Miles typed by hand still do. */
export const placesChanged = (l: HasRoute): boolean => fromMap(l) && moved(l);
const timesFit = (l: HasRoute) => Boolean(l.plan?.trip) && l.plan!.trip!.key === tripKey(l.call, l.plan!.trip!.from, l.plan!.trip!.kind, l.plan!.trip!.driveHoursLeft);

export type FoundRoute = RouteOption & { facts: TripRoute };
/** The picked route of the map, as long as the places are still the same. `timed` = its clock times still count too. */
export function routeOf(l: HasRoute): { route: FoundRoute; timed: boolean } | null {
  if (!l.plan?.trip || moved(l)) return null;
  const found = l.plan.routes.filter((r): r is FoundRoute => Boolean(r.facts));
  const route = found.find((r) => r.id === l.plan!.chosenRouteId) ?? found[0];
  return route ? { route, timed: timesFit(l) } : null;
}

export interface Miles {
  /** null = not known. Never counted as zero. */
  empty: number | null;
  loaded: number | null;
  /** Only when both are known. */
  total: number | null;
  /** All miles that are known. */
  known: number;
  source: string;
}
export function milesOf(l: HasRoute): Miles {
  const { deadheadToPickup, loadedMiles, mileageSource, mileageCheckedAt } = l.call.miles;
  const gone = placesChanged(l);
  const [empty, loaded] = gone ? [null, null] : [deadheadToPickup, loadedMiles];
  const when = mileageCheckedAt ? `, ${new Date(mileageCheckedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : '';
  return { empty, loaded, total: empty !== null && loaded !== null ? empty + loaded : null, known: (empty ?? 0) + (loaded ?? 0), source: empty === null && loaded === null ? '' : fromMap(l) ? `HERE truck route${when}${l.flow?.routeKey && l.flow.routeKey !== placesKey(l) ? ', before the address changed' : ''}` : `${mileageSource === 'Other' ? 'typed by you' : mileageSource}${when}` };
}

/** "Tue, Jan 5, 8:00 AM to 12:00 PM", in the stop's own time. Empty when nothing is known. */
export function stopTime(s: Pick<LoadStop, 'date' | 'startTime' | 'endTime' | 'fcfs'> | undefined): string {
  if (!s) return '';
  const clock = (t: string) => new Date(`2000-01-01T${t}Z`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  const day = s.date ? new Date(`${s.date}T00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
  const times = [...new Set([s.startTime, s.endTime].filter(Boolean))].map(clock).join(' to ');
  return [day, times, s.fcfs === 'yes' ? 'first come, first served' : ''].filter(Boolean).join(', ');
}
