/**
 * Session 1, "Book the load": is there enough time, which route, what rate, and may we press Book.
 * Everything comes from what the dispatcher typed and the app's own records. Pure: no network.
 */
import { approvalState, stageIndex, zonedToUtc } from '@/lib/booking';
import type { BookingCheckItem } from '@/lib/bookingCheck';
import { planTrip, type TripPlan } from '@/lib/hos';
import { tripKey } from '@/lib/routing/trip';
import { STOP_MINUTES } from '@/lib/weather/routeInputs';
import type { RateStats } from '@/lib/market';
import type { CallDetails, LoadFields, LoadPlan } from '@/types/loadRecord';

export const PLAN_MPH = 50;

export function emptyPlan(): LoadPlan {
  return { decision: null, routes: [], chosenRouteId: null, trip: null, mph: null, reload: null, reloadNote: '' };
}

/** Did the dispatcher press Book? Loads from before the Book button count from the packet stage on. */
export function isBooked(load: Pick<LoadFields, 'stage' | 'stageBeforeException'> & { plan?: LoadPlan | null }): boolean {
  if (load.stage === 'cancelled' || load.stage === 'carrier_rejected') return false;
  if (load.plan?.decision) return load.plan.decision.result === 'booked';
  const stage = load.stage === 'problem' ? load.stageBeforeException : load.stage;
  return stage !== null && stageIndex(stage) >= stageIndex('broker_setup');
}

// ---------------------------------------------------------------------------
// Time between pickup and delivery
// ---------------------------------------------------------------------------

export interface TripFit {
  /** Loaded and rolling (UTC ms). */
  leaveAt: number;
  arriveAt: number;
  dueAt: number;
  driveMinutes: number;
  breaks: number;
  rests: number;
  /** Minutes left over. Negative = late. */
  spare: number;
  parts: TripPlan['parts'];
}

/** The trip from the end of the pickup window to the end of the delivery window, inside the legal driving hours. */
export function tripFit(call: Pick<CallDetails, 'stops'>, miles: number | null, mph: number | null): TripFit | null {
  const pickup = call.stops.find((s) => s.type === 'pickup');
  const drop = [...call.stops].reverse().find((s) => s.type === 'delivery');
  const from = pickup?.endTime || pickup?.startTime;
  const to = drop?.endTime || drop?.startTime;
  if (!pickup?.date || !drop?.date || !from || !to || !miles || !mph) return null;
  const pickupAt = zonedToUtc(pickup.date, from, pickup.timeZone);
  const dueAt = zonedToUtc(drop.date, to, drop.timeZone);
  const driveMinutes = Math.round((miles / mph) * 60);
  // A fresh driver at the pickup, two hours of loading, then the road.
  const plan = planTrip(driveMinutes, pickupAt, { drive: null, duty: null, cycle: null }, [{ atDrive: 0, minutes: STOP_MINUTES }]);
  return {
    leaveAt: pickupAt + STOP_MINUTES * 60_000, arriveAt: plan.arriveAt, dueAt, driveMinutes, breaks: plan.breaks, rests: plan.rests,
    spare: Math.round((dueAt - plan.arriveAt) / 60_000), parts: plan.parts,
  };
}

/**
 * Minutes left over on the whole trip: at the pickup or at the delivery, whichever is tighter. Negative = late.
 * null = not known. The map service's answer wins, as long as the load is still the same as when it was asked.
 */
export function timeLeft(load: Pick<LoadFields, 'call'> & { plan?: LoadPlan | null }): number | null {
  const trip = load.plan?.trip;
  const route = load.plan?.routes.find((r) => r.id === load.plan?.chosenRouteId)?.facts;
  if (trip && route) {
    if (trip.key !== tripKey(load.call, trip.from, trip.kind, trip.driveHoursLeft)) return null;
    const known = [trip.pickupSpare, route.spare].filter((n): n is number => n !== null);
    const least = known.length ? Math.min(...known) : null;
    return known.length === 2 || (least !== null && least < 0) ? least : null;
  }
  return tripFit(load.call, load.call.miles.loadedMiles, load.plan?.mph ?? PLAN_MPH)?.spare ?? null;
}

// ---------------------------------------------------------------------------
// Rate
// ---------------------------------------------------------------------------

export interface RateRangeGuess {
  low: number;
  high: number;
  /** "board" = typed from a load board; "own" = your own booked loads on this lane. */
  source: 'board' | 'own';
  count: number;
}

/** What this lane really pays per loaded mile, from typed or own numbers only. null = nothing to go on. */
export function realisticRate(rate: Pick<CallDetails['rate'], 'marketLowPerLoadedMile' | 'marketAvgPerLoadedMile' | 'marketHighPerLoadedMile'>, own: RateStats): RateRangeGuess | null {
  const typed = [rate.marketLowPerLoadedMile, rate.marketAvgPerLoadedMile, rate.marketHighPerLoadedMile].filter((n): n is number => n !== null && n > 0);
  if (typed.length) return { low: Math.min(...typed), high: Math.max(...typed), source: 'board', count: typed.length };
  if (own.low !== null && own.high !== null) return { low: own.low, high: own.high, source: 'own', count: own.withRate };
  return null;
}

// ---------------------------------------------------------------------------
// Book / Don't book
// ---------------------------------------------------------------------------

export interface GateItem {
  id: string;
  text: string;
  fix: string;
}

export interface BookGate {
  /** Must be fixed before Book. */
  stop: GateItem[];
  /** Still open: Book is allowed, but the truck cannot be sent before they are done. */
  later: GateItem[];
}

/** Not known is not good enough for these: they are checked before giving the broker a yes. */
const CHECK_BEFORE_BOOK = new Set(['broker.mc']);
/** Belongs to the second session, after booking. */
const AFTER_BOOK = new Set(['broker.packet']);

export function bookGate(load: Pick<LoadFields, 'call' | 'checks'>, items: BookingCheckItem[], clashes: { brokerLoadNumber: string }[] = []): BookGate {
  const gate: BookGate = { stop: [], later: [] };
  for (const i of items) {
    if (!i.critical || i.light === 'green' || i.override) continue;
    const stop = !AFTER_BOOK.has(i.id) && (i.light === 'red' || CHECK_BEFORE_BOOK.has(i.id));
    gate[stop ? 'stop' : 'later'].push({ id: i.id, text: `${i.label}: ${i.detail}`, fix: i.fix });
  }
  if (!load.call.rate.brokerBaseRate) gate.stop.push({ id: 'deal.rate', text: 'No agreed rate', fix: 'Type the rate you agreed with the broker.' });
  if (!load.checks['found.fit']) gate.stop.push({ id: 'deal.fit', text: 'Load fits the truck: not ticked', fix: 'Check the trailer, weight and size, then tick “Fits the truck”.' });
  for (const c of clashes) gate.stop.push({ id: 'deal.clash', text: `Truck is already on load ${c.brokerLoadNumber || '(no number)'} at the same time`, fix: 'Pick another truck or move the times.' });
  return gate;
}

/** Why this load may not be saved as booked. Also used by the server. */
export function bookProblems(load: LoadFields, gate: BookGate): string[] {
  const reasons = gate.stop.map((s) => s.text);
  if (approvalState(load).state !== 'approved') reasons.push('The driver or carrier has not said yes to these terms');
  return reasons;
}

export const NOT_BOOKED_REASONS = ['Rate too low', 'Load is gone', 'Driver said no', 'Times do not work', 'Broker not safe', 'Other'] as const;
