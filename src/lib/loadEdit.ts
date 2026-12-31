/** Small changes to a load. Each one takes the newest load, so two quick changes never undo each other. Pure. */
import { createDefaultStop } from '@/lib/defaults';
import { milesOf } from '@/lib/loads';
import type { LoadFlow } from '@/types/flow';
import type { LoadStop } from '@/types/load';
import type { CallDetails, LoadFields, LoadStage } from '@/types/loadRecord';

export type LoadEdit = (load: LoadFields) => Partial<LoadFields>;

type Parts = Omit<CallDetails, 'stops' | 'dispatcherName' | 'selectedTruckId' | 'callNotes'>;
export const setCall = <K extends keyof Parts>(part: K, change: Partial<NonNullable<Parts[K]>>): LoadEdit => (l) => ({ call: { ...l.call, [part]: { ...l.call[part], ...change } } });
export const setFlow = (change: Partial<LoadFlow>): LoadEdit => (l) => ({ flow: { ...l.flow!, ...change } });
export const setAnswer = (key: string, value: string): LoadEdit => (l) => ({ flow: { ...l.flow!, answers: { ...l.flow!.answers, [key]: value } } });

const TOWN: (keyof LoadStop)[] = ['city', 'state'];
/** A new town has an unknown time zone until the map finds it again. */
export const setStop = (id: string, change: Partial<LoadStop>): LoadEdit => (l) => ({
  call: { ...l.call, stops: l.call.stops.map((s) => (s.id === id ? { ...s, ...((s.city.trim() ? TOWN : [...TOWN, 'zip' as const]).some((k) => k in change && change[k] !== s[k]) ? { timeZone: '' } : {}), ...change } : s)) },
});
/** Pickups stay before deliveries. */
export const addStop = (type: LoadStop['type']): LoadEdit => (l) => {
  const at = type === 'pickup' ? l.call.stops.filter((s) => s.type === 'pickup').length : l.call.stops.length;
  return { call: { ...l.call, stops: [...l.call.stops.slice(0, at), createDefaultStop(type), ...l.call.stops.slice(at)] } };
};
export const removeStop = (id: string): LoadEdit => (l) => ({ call: { ...l.call, stops: l.call.stops.filter((s) => s.id !== id) } });

/** Miles typed by hand. The other number stays as it is on the screen. */
export const setMiles = (change: { empty?: number | null; loaded?: number | null }, at: string): LoadEdit => (l) => {
  const now = milesOf(l);
  return { call: { ...l.call, miles: { ...l.call.miles, deadheadToPickup: 'empty' in change ? change.empty! : now.empty, loadedMiles: 'loaded' in change ? change.loaded! : now.loaded, mileageSource: 'Other', mileageCheckedAt: at } } };
};

export const tick = (id: string, by: string, at: string): LoadEdit => (l) => {
  const checks = { ...l.checks };
  if (checks[id]) delete checks[id];
  else checks[id] = { by, at };
  return { checks };
};

/** The board price before the call. After the call the agreed rate counts. */
export const setPostedRate = (n: number | null): LoadEdit => (l) => ({
  flow: { ...l.flow!, postedRate: n }, ...(l.flow!.rateAgreedAt ? {} : { call: { ...l.call, rate: { ...l.call.rate, brokerBaseRate: n } } }),
});
export const agreeRate = (n: number | null, at: string): LoadEdit => (l) => ({ flow: { ...l.flow!, rateAgreedAt: n === null ? null : at }, call: { ...l.call, rate: { ...l.call.rate, brokerBaseRate: n ?? l.flow!.postedRate } } });

const ORDER: LoadStage[] = ['found', 'waiting_carrier_ok', 'broker_setup', 'rc_check', 'booked', 'driver_sheet_sent'];
const STAGE_OF: Record<string, LoadStage> = { 'find-loads': 'found', 'call-broker': 'waiting_carrier_ok', 'driver-confirmation': 'waiting_carrier_ok', 'carrier-setup': 'broker_setup', 'rate-confirmation': 'rc_check', dispatch: 'booked' };
/** Moves a load to a workflow step. The status never goes back by itself. */
export const moveTo = (slug: string): LoadEdit => (l) => {
  const [now, next] = [ORDER.indexOf(l.stage), ORDER.indexOf(STAGE_OF[slug] ?? 'found')];
  return { flow: { ...l.flow!, movedTo: slug }, ...(now >= 0 && next > now ? { stage: ORDER[next] } : {}) };
};
