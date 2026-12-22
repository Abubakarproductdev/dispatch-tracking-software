/**
 * Session 1, "Book the load": is there enough time, which route, what rate, and may we press Book.
 * Everything comes from what the dispatcher typed and the app's own records. Pure: no network.
 */
import { approvalState, stageIndex, zonedToUtc } from '@/lib/booking';
import type { BookingCheckItem } from '@/lib/bookingCheck';
import { roundCurrency } from '@/lib/calculations';
import { planTrip, type TripPlan } from '@/lib/hos';
import { STOP_MINUTES } from '@/lib/weather/routeInputs';
import type { RateStats } from '@/lib/market';
import type { CallDetails, LoadFields, LoadPlan, RouteOption } from '@/types/loadRecord';

export const PLAN_MPH = 50;

export function emptyPlan(): LoadPlan {
  return { decision: null, routes: [], chosenRouteId: null, mph: null, reload: null, reloadNote: '' };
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

// ---------------------------------------------------------------------------
// Routes the dispatcher typed
// ---------------------------------------------------------------------------

/** "Amarillo TX, Albuquerque, NM" → ["Amarillo, TX", "Albuquerque, NM"]. ZIP codes stay as they are. */
export function viaPlaces(text: string): string[] {
  const out: string[] = [];
  for (const part of text.split(/[,;>\n]/).map((x) => x.trim()).filter(Boolean)) {
    if (/^[A-Za-z]{2}$/.test(part) && out.length && !out[out.length - 1].includes(',')) out[out.length - 1] += `, ${part.toUpperCase()}`;
    else out.push(part.replace(/^(.*[A-Za-z.])\s+([A-Za-z]{2})$/, (_, city: string, state: string) => `${city}, ${state.toUpperCase()}`));
  }
  return out;
}

export interface RouteScore {
  id: string;
  driveMinutes: number | null;
  /** Miles × running cost + tolls. null while the miles or the running cost are unknown. */
  cost: number | null;
  onTime: boolean | null;
  best: boolean;
}

/**
 * Compares the typed routes. Best = no severe weather, then on time, then the lowest cost (or miles).
 * It only ranks what was typed: the app has no map and does not know closures, traffic or truck limits.
 */
export function scoreRoutes(routes: RouteOption[], call: Pick<CallDetails, 'stops'>, mph: number | null, costPerMile: number | null): RouteScore[] {
  const scored = routes.map((r) => {
    const fit = tripFit(call, r.miles, mph);
    return {
      id: r.id,
      driveMinutes: r.miles && mph ? Math.round((r.miles / mph) * 60) : null,
      cost: r.miles && costPerMile ? roundCurrency(r.miles * costPerMile + (r.tolls ?? 0)) : null,
      onTime: fit ? fit.spare >= 0 : null,
      // Safety first: a late appointment can be moved, dangerous weather cannot.
      bad: Number(r.weather?.level === 'red') * 2 + Number(fit !== null && fit.spare < 0),
      size: r.miles ? (costPerMile ? r.miles * costPerMile + (r.tolls ?? 0) : r.miles) : Infinity,
    };
  });
  const usable = scored.filter((r) => Number.isFinite(r.size));
  const best = usable.length > 1 ? [...usable].sort((a, b) => a.bad - b.bad || a.size - b.size)[0].id : null;
  return scored.map(({ id, driveMinutes, cost, onTime }) => ({ id, driveMinutes, cost, onTime, best: id === best }));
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
