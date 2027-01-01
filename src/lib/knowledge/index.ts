/** Turns the knowledge in usa.ts into short facts about one load: the pickup, the delivery and the way. Pure. */
import { stopAddress } from '@/lib/loads';
import type { LoadStop } from '@/types/load';
import type { LoadRecord } from '@/types/loadRecord';
import { codeOf, HUBS, STATES, straightMiles } from '@/lib/places';
import { chainRules } from '@/lib/routing/roadRules';
import { lineMiles, milesToLine } from '@/lib/routing/geo';
import type { EquipmentType } from '@/types/load';
import type { LatLon, TruckKind } from '@/types/trip';
import { FEW_PARKING, FREIGHT, HARD_ROADS, MILE_TAX, PRODUCE, SLOW, SOURCES, THEFT, THEFT_STATES, TIGHT, TOLL_ROADS, TOWNS, WEEK_RATES, type Source, type SourceId, type Spot } from './usa';

export type Topic = 'freight' | 'season' | 'rate' | 'traffic' | 'streets' | 'theft' | 'parking' | 'tolls' | 'tax' | 'hills' | 'rules';
export interface Fact {
  about: 'pickup' | 'delivery' | 'way';
  topic: Topic;
  level: 'good' | 'info' | 'watch' | 'bad';
  text: string;
  source: SourceId;
  /** The exact page, when the source has one per state. */
  href?: string;
  /** Freight only: how much of all tons go out, 0 to 1. For the small bar. */
  out?: number;
}
export interface Area { city: string; state: string; at: LatLon | null }
export interface Lane {
  from: Area | null;
  to: Area | null;
  equipment: EquipmentType | null;
  kind: TruckKind;
  /** 1 to 12 */
  month: number;
  now: number;
  /** The worked-out route. null = not known yet. */
  way: { line: LatLon[]; states: string[]; stateMiles?: Record<string, number> } | null;
}

export const sourceOf = (id: SourceId): Source => SOURCES[id];

/** The middle of a known city. Other towns only get a place from the map. */
export function hubAt(city: string, state: string): LatLon | null {
  const name = city.trim().toLowerCase().replace(/^st /, 'st. ');
  const hub = HUBS.find((h) => h.state === codeOf(state) && h.city.toLowerCase() === name);
  const town = TOWNS.find((t) => t[1] === codeOf(state) && t[0].toLowerCase() === name);
  return hub ? [hub.lat, hub.lon] : town ? [town[2], town[3]] : null;
}

const inSeason = ([from, to]: [number, number], month: number) => (from <= to ? month >= from && month <= to : month >= from || month <= to);
const near = (at: LatLon, s: Spot) => straightMiles({ lat: at[0], lon: at[1] }, s) <= s.within;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export interface UsualMarket { level: 'easy' | 'even' | 'hard'; ratio: number; out: number; why: string }
/** How easy it usually is to get a load out of a state. A yearly picture of all truck freight, not today's market. */
export function usualMarket(state: string): UsualMarket | null {
  const f = FREIGHT[codeOf(state)];
  if (!f) return null;
  const ratio = Math.round((f[0] / f[1]) * 100) / 100;
  const name = STATES[codeOf(state)];
  const base = { ratio, out: f[0] };
  const tons = `${ratio.toFixed(2)} tons go out for each ton that comes in`;
  if (ratio <= 0.8) return { ...base, level: 'hard', why: `${name} is usually a backhaul state: ${tons}` };
  if (f[0] < 28) return { ...base, level: 'hard', why: `Few loads leave ${name}: ${f[0]} million tons a year (Texas: ${FREIGHT.TX[0]})` };
  if (ratio >= 1.05) return { ...base, level: 'easy', why: `${name} is usually a headhaul state: ${tons}` };
  return { ...base, level: 'even', why: `${name} is usually about even: ${tons}` };
}

/** Truck mile taxes of a full-size semi. null = the miles per state are not known, or it is a smaller truck. */
export function mileTax(stateMiles: Record<string, number> | undefined, kind: TruckKind): { dollars: number; parts: string[] } | null {
  if (!stateMiles || kind !== 'semi') return null;
  const hit = Object.keys(stateMiles).filter((s) => MILE_TAX[s] && stateMiles[s] >= 1);
  return { dollars: Math.round(hit.reduce((a, s) => a + stateMiles[s] * MILE_TAX[s], 0)), parts: hit.map((s) => `${s} ${Math.round(stateMiles[s])} miles × $${MILE_TAX[s]}`) };
}

const minutes = (mph: number) => Math.round((20 / mph) * 60);
const slowText = (s: (typeof SLOW)[number]) => `${s.name}: 20 miles take a truck about ${minutes(s.rush)} minutes in rush hour and ${minutes(s.calm)} minutes outside it (${s.worst}, number ${s.rank} of the US truck bottlenecks)`;

/** Facts about one end of the trip. */
/** The town of a stop, with its place from the map (to about 7 miles) or from the list of known cities. */
export function areaOf(load: LoadRecord, s: LoadStop | undefined): Area | null {
  const state = codeOf(s?.state ?? '');
  if (!s || !state) return null;
  const hit = load.flow?.places?.[stopAddress(s).toLowerCase()];
  return { city: s.city.trim(), state, at: hit ? [Math.round(hit.lat * 10) / 10, Math.round(hit.lon * 10) / 10] : hubAt(s.city, state) };
}

export function areaFacts(area: Area, about: 'pickup' | 'delivery', lane: Pick<Lane, 'equipment' | 'kind' | 'month' | 'now'>): Fact[] {
  const state = codeOf(area.state);
  if (!state) return [];
  const at = area.at ?? hubAt(area.city, state);
  const facts: Fact[] = [];
  const add = (topic: Topic, level: Fact['level'], text: string, source: SourceId, out?: number) => facts.push({ about, topic, level, text, source, ...(out === undefined ? {} : { out }) });
  const end = about === 'delivery';

  const usual = usualMarket(state);
  // At the pickup the balance works the other way: few trucks want to come, or many stand there.
  if (usual) add('freight', !end ? 'info' : usual.level === 'hard' ? 'bad' : usual.level === 'easy' ? 'good' : 'info', usual.why, 'faf', FREIGHT[state][0] / (FREIGHT[state][0] + FREIGHT[state][1]));
  if (end && state === 'MT' && area.city.trim().toLowerCase() === 'billings') add('freight', 'bad', 'Billings: 2.19 loads come in for each load out, the least balanced market in a DAT study', 'billings');
  const season = PRODUCE[state];
  if (season && inSeason(season, lane.month)) add('season', lane.equipment === 'reefer' ? 'good' : 'info', `Produce season in ${STATES[state]} (${MONTHS[season[0] - 1]} to ${MONTHS[season[1] - 1]}): more reefer loads go out${end ? '' : ', so reefers can ask for more'}`, 'produce');
  const table = lane.equipment === 'reefer' ? WEEK_RATES.reefer : lane.equipment === 'dry_van' ? WEEK_RATES.dry_van : null;
  if (table?.[state] && lane.now - Date.parse(WEEK_RATES.ended) < 31 * 86_400_000) add('rate', !end ? 'info' : table[state] < table.us * 0.9 ? 'bad' : table[state] > table.us * 1.05 ? 'good' : 'info', `Average ${lane.equipment === 'reefer' ? 'reefer' : 'van'} pay out of ${state === 'FL' ? 'Florida and south Georgia' : state === 'CA' ? 'California' : 'the Carolinas'}: $${table[state].toFixed(2)} a mile without fuel, the US average is $${table.us.toFixed(2)}, so ${Math.abs(Math.round((table[state] / table.us - 1) * 100))}% ${table[state] < table.us ? 'less' : 'more'} (week to December 18, 2026)`, 'dat');

  if (at) {
    const slow = SLOW.find((s) => near(at, s));
    if (slow) add('traffic', slow.rush < 30 ? 'bad' : 'watch', slowText(slow), 'atri');
    for (const t of TIGHT.filter((x) => x.state === state && near(at, x) && (!x.only || (x.only === 'semi') === (lane.kind === 'semi')))) add('streets', t.bad ? 'bad' : 'watch', t.text, t.source);
  }
  const theft = at ? THEFT.find((t) => near(at, t)) : undefined;
  if (theft) add('theft', 'bad', `${theft.name}, cargo theft: ${theft.why}. Park only in a guarded or busy place`, 'theft');
  else if (THEFT_STATES[state] >= 0.5) add('theft', 'watch', `Cargo theft in ${STATES[state]} is high for its truck miles (index ${THEFT_STATES[state]}, the worst state is 1)`, 'theft');
  if (FEW_PARKING.includes(state)) add('parking', 'watch', `${STATES[state]}: truck parking is hard to find at night. Plan the rest place early`, 'parking');
  if (state === 'CA' && lane.kind !== 'van') add('rules', 'watch', 'California: diesel trucks over 14,000 lbs need a Clean Truck Check, also trucks from other states', 'carb');
  return facts;
}

/** Facts about the road between them. Without a route only the toll roads and taxes of the two ends are known. */
export function wayFacts(lane: Lane): Fact[] {
  const facts: Fact[] = [];
  const add = (topic: Topic, level: Fact['level'], text: string, source: SourceId, href?: string) => facts.push({ about: 'way', topic, level, text, source, ...(href ? { href } : {}) });
  const ends = [...new Set([lane.from, lane.to].map((a) => codeOf(a?.state ?? '')).filter(Boolean))];
  const states = lane.way?.states.length ? lane.way.states : ends;
  if (!lane.way) {
    for (const s of states) if (TOLL_ROADS[s]) add('tolls', 'watch', `${STATES[s]} has toll roads: ${TOLL_ROADS[s].roads}${TOLL_ROADS[s].price && lane.kind === 'semi' ? `. ${TOLL_ROADS[s].price![0].toUpperCase()}${TOLL_ROADS[s].price!.slice(1)}` : ''}`, TOLL_ROADS[s].source ?? 'tollRoads');
  } else {
    const line = lane.way.line;
    if (line.length > 1) {
      const ours = [lane.from, lane.to].map((a) => a && (a.at ?? hubAt(a.city, a.state))).filter((x): x is LatLon => Boolean(x));
      const met = <S extends Spot>(list: S[], within: (s: S) => number) => list.map((s) => ({ s, hit: milesToLine([s.lat, s.lon], line) })).filter((x) => x.hit.miles <= within(x.s)).sort((a, b) => a.hit.index - b.hit.index).map((x) => x.s);
      // The saved line is thinned to 70 points, so on a long trip it cuts corners.
      const slack = line.reduce((a, p, i) => (i ? a + lineMiles(line[i - 1], p) : 0), 0) / 400;
      const slow = met(SLOW, (s) => Math.min(s.within, 12) + slack).filter((s) => !ours.some((at) => near(at, s)));
      for (const s of slow.slice(0, 4)) add('traffic', 'watch', slowText(s), 'atri');
      const winter = lane.month >= 10 || lane.month <= 4;
      const hard = met(HARD_ROADS, (s) => s.within - 3 + slack);
      for (const h of hard.slice(0, 5)) add('hills', h.winter && winter ? 'bad' : 'watch', `${h.name}, ${h.road} in ${h.state}: ${h.text}${h.winter && winter ? '. Ice and snow are possible in this month' : ''}`, h.source);
      // The chain law only matters where the route really crosses a mountain.
      if (winter && lane.kind !== 'van') for (const r of chainRules([...new Set(hard.filter((h) => h.winter).map((h) => h.state))], Date.UTC(2027, lane.month - 1, 15))) add('rules', 'watch', `${STATES[r.state]} chains: ${r.rule}`, 'chains', r.href);
    }
    const parking = states.filter((s) => FEW_PARKING.includes(s) && !ends.includes(s));
    if (parking.length) add('parking', 'watch', `Truck parking is hard to find at night in ${parking.join(', ')}`, 'parking');
  }
  const tax = mileTax(lane.way?.stateMiles, lane.kind);
  if (tax && tax.dollars >= 5) add('tax', 'watch', `Truck mile tax: up to $${tax.dollars} (${tax.parts.join(', ')})`, 'mileTax');
  else if (!tax && lane.kind === 'semi') for (const s of states) if (MILE_TAX[s]) add('tax', 'watch', `${STATES[s]} charges trucks of 80,000 lbs a mile tax of $${MILE_TAX[s]} a mile`, 'mileTax');
  return facts;
}

export const laneFacts = (lane: Lane): Fact[] => [...(lane.to ? areaFacts(lane.to, 'delivery', lane) : []), ...(lane.from ? areaFacts(lane.from, 'pickup', lane) : []), ...wayFacts(lane)];
