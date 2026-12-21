/**
 * Market Check: the numbers of one offer, and what the dispatcher's OWN records say about similar lanes.
 * Pure: no network. Nothing here is a current market rate: the app has no load board or rate service.
 */
import type { LoadFields, LoadStage } from '@/types/loadRecord';
import type { EquipmentType } from '@/types/load';
import type { MarketObservationFields } from '@/types/market';

// ---------------------------------------------------------------------------
// One offer
// ---------------------------------------------------------------------------

export interface OfferInput {
  deadheadMiles: number | null;
  loadedMiles: number | null;
  /** Total pay offered, dollars. */
  rate: number | null;
  /** Miles per gallon of this truck. */
  mpg: number | null;
  /** Diesel price the carrier pays, dollars per gallon, typed by hand. */
  fuelPrice: number | null;
  /** Toll cost for the chosen route, typed by hand. */
  tolls: number | null;
  /** Other running cost per mile, NOT fuel (truck payment, insurance, maintenance, driver pay…). */
  costPerMile: number | null;
  /** Anything else for this trip: lumper not reimbursed, parking, scale tickets… */
  otherCosts: number | null;
}

export interface OfferResult {
  totalMiles: number | null;
  ratePerLoadedMile: number | null;
  ratePerTotalMile: number | null;
  fuel: number | null;
  tolls: number;
  operating: number | null;
  other: number;
  /** Rate minus every cost that is known. null when the rate is missing. */
  profit: number | null;
  profitPerTotalMile: number | null;
  /** Costs that could not be counted because an input is missing. */
  missing: string[];
}

const money = (n: number) => Math.round(n * 100) / 100;

export function calculateOffer(i: OfferInput): OfferResult {
  const missing: string[] = [];
  const loaded = i.loadedMiles && i.loadedMiles > 0 ? i.loadedMiles : null;
  const dead = i.deadheadMiles && i.deadheadMiles > 0 ? i.deadheadMiles : 0;
  const total = loaded !== null ? loaded + dead : null;
  if (loaded === null) missing.push('loaded miles');
  if (i.rate === null) missing.push('rate');

  let fuel: number | null = null;
  if (total !== null && i.mpg && i.mpg > 0 && i.fuelPrice && i.fuelPrice > 0) fuel = money((total / i.mpg) * i.fuelPrice);
  else missing.push('fuel (enter miles per gallon and the diesel price)');
  const operating = total !== null && i.costPerMile !== null && i.costPerMile >= 0 ? money(total * i.costPerMile) : null;
  if (operating === null) missing.push('operating cost per mile');

  const tolls = Math.max(0, i.tolls ?? 0);
  const other = Math.max(0, i.otherCosts ?? 0);
  const profit = i.rate === null ? null : money(i.rate - (fuel ?? 0) - (operating ?? 0) - tolls - other);
  return {
    totalMiles: total,
    ratePerLoadedMile: i.rate !== null && loaded ? money(i.rate / loaded) : null,
    ratePerTotalMile: i.rate !== null && total ? money(i.rate / total) : null,
    fuel,
    tolls,
    operating,
    other,
    profit,
    profitPerTotalMile: profit !== null && total ? money(profit / total) : null,
    missing,
  };
}

// ---------------------------------------------------------------------------
// History from the app's own records
// ---------------------------------------------------------------------------

export interface Lane {
  originCity: string;
  originState: string;
  destinationCity: string;
  destinationState: string;
}

export type HistorySource = 'booked_load' | 'quoted_load' | 'observation';

/** One past record, in one shape whether it came from a load or a market note. */
export interface HistoryRecord extends Lane {
  id: string;
  source: HistorySource;
  equipment: EquipmentType;
  rate: number | null;
  loadedMiles: number | null;
  ratePerMile: number | null;
  /** Local date (YYYY-MM-DD): pickup date for loads, the date seen for notes. */
  date: string;
  /** true when the load was delivered (or later). */
  delivered: boolean;
  label: string;
  note: string;
}

const BOOKED: LoadStage[] = ['booked', 'driver_sheet_sent', 'going_to_pickup', 'loaded', 'in_transit', 'delivered', 'invoiced', 'paid'];
const DELIVERED: LoadStage[] = ['delivered', 'invoiced', 'paid'];
const LOST: LoadStage[] = ['cancelled', 'carrier_rejected', 'tonu'];

const clean = (s: string) => s.trim().toLowerCase();
export const sameState = (a: string, b: string) => Boolean(a.trim()) && clean(a) === clean(b);
export const sameCity = (a: string, b: string) => Boolean(a.trim()) && clean(a) === clean(b);

type LoadLike = Pick<LoadFields, 'stage' | 'stageBeforeException' | 'call' | 'brokerLoadNumber' | 'brokerName'> & { id: string; createdAt: string };

export function historyFromLoad(load: LoadLike): HistoryRecord | null {
  const stage = load.stage === 'problem' && load.stageBeforeException ? load.stageBeforeException : load.stage;
  if (LOST.includes(stage)) return null;
  const stops = load.call.stops ?? [];
  const first = stops.find((s) => s.type === 'pickup') ?? stops[0];
  const last = [...stops].reverse().find((s) => s.type === 'delivery') ?? stops[stops.length - 1];
  if (!first || !last || !first.state.trim() || !last.state.trim()) return null;
  const rate = load.call.rate?.brokerBaseRate ?? null;
  const loadedMiles = load.call.miles?.loadedMiles ?? null;
  return {
    id: load.id,
    source: BOOKED.includes(stage) ? 'booked_load' : 'quoted_load',
    originCity: first.city.trim(),
    originState: first.state.trim().toUpperCase(),
    destinationCity: last.city.trim(),
    destinationState: last.state.trim().toUpperCase(),
    equipment: load.call.loadBasics?.equipmentRequired ?? 'other',
    rate,
    loadedMiles,
    ratePerMile: rate !== null && loadedMiles ? money(rate / loadedMiles) : null,
    date: first.date || load.createdAt.slice(0, 10),
    delivered: DELIVERED.includes(stage),
    label: `Load ${load.brokerLoadNumber || load.id.slice(0, 6)}${load.brokerName ? ` · ${load.brokerName}` : ''}`,
    note: '',
  };
}

export function historyFromObservation(o: MarketObservationFields & { id: string }): HistoryRecord {
  return {
    id: o.id,
    source: 'observation',
    originCity: o.originCity.trim(),
    originState: o.originState.trim().toUpperCase(),
    destinationCity: o.destinationCity.trim(),
    destinationState: o.destinationState.trim().toUpperCase(),
    equipment: o.equipment,
    rate: o.rate,
    loadedMiles: o.loadedMiles,
    ratePerMile: o.rate !== null && o.loadedMiles ? money(o.rate / o.loadedMiles) : null,
    date: o.observedOn,
    delivered: false,
    label: `Market note by ${o.recordedBy || 'dispatcher'}`,
    note: o.note,
  };
}

export interface RateStats {
  count: number;
  /** Records that had a rate per mile. */
  withRate: number;
  average: number | null;
  low: number | null;
  high: number | null;
  firstDate: string | null;
  lastDate: string | null;
}

export function rateStats(records: HistoryRecord[]): RateStats {
  const rates = records.map((r) => r.ratePerMile).filter((r): r is number => r !== null);
  const dates = records.map((r) => r.date).filter(Boolean).sort();
  return {
    count: records.length,
    withRate: rates.length,
    average: rates.length ? money(rates.reduce((a, b) => a + b, 0) / rates.length) : null,
    low: rates.length ? Math.min(...rates) : null,
    high: rates.length ? Math.max(...rates) : null,
    firstDate: dates[0] ?? null,
    lastDate: dates[dates.length - 1] ?? null,
  };
}

export interface MarketHistory {
  /** Booked loads on the same state-to-state lane (same cities first). */
  booked: HistoryRecord[];
  bookedStats: RateStats;
  /** Loads that were quoted but not booked on the lane. Shown apart: an offer is not a booked rate. */
  quoted: HistoryRecord[];
  /** Manual market notes on the lane. */
  observations: HistoryRecord[];
  observationStats: RateStats;
  /** Loads that left the delivery state before: where the truck may find its next load. */
  outbound: HistoryRecord[];
  outboundStats: RateStats;
  /** Where delivered loads from the pickup state went, most often first. */
  destinations: { state: string; count: number; averageRatePerMile: number | null; lastDate: string }[];
}

const newestFirst = (a: HistoryRecord, b: HistoryRecord) => b.date.localeCompare(a.date);

export function marketHistory(all: HistoryRecord[], lane: Lane, equipment: EquipmentType | null): MarketHistory {
  const eq = (r: HistoryRecord) => equipment === null || r.equipment === equipment;
  const onLane = (r: HistoryRecord) => sameState(r.originState, lane.originState) && sameState(r.destinationState, lane.destinationState) && eq(r);
  const cityScore = (r: HistoryRecord) => Number(sameCity(r.originCity, lane.originCity)) + Number(sameCity(r.destinationCity, lane.destinationCity));
  const byCloseness = (a: HistoryRecord, b: HistoryRecord) => cityScore(b) - cityScore(a) || newestFirst(a, b);

  const booked = all.filter((r) => r.source === 'booked_load' && onLane(r)).sort(byCloseness);
  const quoted = all.filter((r) => r.source === 'quoted_load' && onLane(r)).sort(byCloseness);
  const observations = all.filter((r) => r.source === 'observation' && onLane(r)).sort(byCloseness);
  const outbound = all.filter((r) => r.source === 'booked_load' && eq(r) && sameState(r.originState, lane.destinationState)).sort(newestFirst);

  const groups = new Map<string, HistoryRecord[]>();
  for (const r of all) {
    if (r.source !== 'booked_load' || !r.delivered || !eq(r) || !sameState(r.originState, lane.originState)) continue;
    groups.set(r.destinationState, [...(groups.get(r.destinationState) ?? []), r]);
  }
  const destinations = [...groups.entries()]
    .map(([state, list]) => ({ state, count: list.length, averageRatePerMile: rateStats(list).average, lastDate: list.map((r) => r.date).sort().pop() ?? '' }))
    .sort((a, b) => b.count - a.count || (b.averageRatePerMile ?? 0) - (a.averageRatePerMile ?? 0));

  return {
    booked,
    bookedStats: rateStats(booked),
    quoted,
    observations,
    observationStats: rateStats(observations),
    outbound,
    outboundStats: rateStats(outbound),
    destinations,
  };
}

/** How old the newest record is, in plain words. History is never "the market today". */
export function ageText(date: string | null, today: string): string {
  if (!date) return 'no dates';
  const days = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`)) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 60) return `${days} days ago`;
  return `${Math.round(days / 30)} months ago`;
}
