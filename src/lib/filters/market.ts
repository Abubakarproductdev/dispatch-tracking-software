/** Filter 3: what happens after the delivery? From typed rates, the app's own past loads, and what the state is usually like. */
import { cityOf, lastDelivery, placesChanged, stopAddress, towns } from '@/lib/loads';
import { historyFromLoad, rateStats, sameState, type RateStats } from '@/lib/market';
import { compareMove, demand, direction, isOld, rateFor, rateName, sourceText, type Demand, type Direction } from '@/lib/marketRates';
import { usualMarket } from '@/lib/knowledge';
import { codeOf, nearbyHubs, type Hub } from '@/lib/places';
import type { MarketRate } from '@/types/flow';
import { judge, type Check, type FilterInput, type FilterResult, type LoadFilter } from './types';

export interface MarketFacts {
  /** "Atlanta, GA". Empty = unknown. */
  place: string;
  rate: MarketRate | null;
  /** false = no number for the city itself, so it is one from the same state. */
  exact: boolean;
  old: boolean;
  direction: Direction | null;
  demand: { perTruck: number; level: Demand } | null;
  /** true = a tri-haul is likely needed. null = not known. */
  triangulate: boolean | null;
  /** The user's own booked loads out of this state. */
  own: RateStats;
  nearby: (Hub & { miles: number; rate: MarketRate | null })[];
}

const today = (now: number) => new Date(now).toLocaleDateString('en-CA');

export function marketFacts({ load, truck, carrier, rates, loads, now }: FilterInput): MarketFacts {
  const drop = lastDelivery(load);
  const place = { city: drop?.city ?? '', state: drop?.state ?? '' };
  const equipment = truck?.equipment ?? load.call.loadBasics.equipmentRequired;
  const hit = rateFor(rates, place, equipment);
  const way = hit ? direction(hit.rate) : null;
  const need = hit ? demand(hit.rate) : null;
  const cost = carrier?.costPerMile?.perMile ?? null;
  const out = hit?.rate.outPerMile ?? null;
  const bad = [way === 'backhaul', need?.level === 'weak', out !== null && cost !== null && out < cost];
  const known = way !== null || need !== null || (out !== null && cost !== null);
  const found = drop && !placesChanged(load) ? (load.flow?.places ?? {}) : {};
  const address = drop ? stopAddress(drop).toLowerCase() : '';
  const town = towns(JSON.stringify([address]));
  const at = found[address] ?? (place.state ? Object.entries(found).find(([text]) => towns(JSON.stringify([text])) === town)?.[1] : undefined);
  return {
    place: cityOf(drop), rate: hit?.rate ?? null, exact: hit?.exact ?? false, old: hit ? isOld(hit.rate, today(now)) : false, direction: way, demand: need,
    triangulate: known ? bad.some(Boolean) : null,
    own: rateStats(loads.filter((l) => l.id !== load.id).map(historyFromLoad).filter((r) => r !== null).filter((r) => r.source === 'booked_load' && sameState(codeOf(r.originState), codeOf(place.state)) && (equipment === null || r.equipment === equipment))),
    nearby: at ? nearbyHubs(at).map((h) => ({ ...h, rate: rateFor(rates, h, equipment)?.exact ? rateFor(rates, h, equipment)!.rate : null })) : [],
  };
}

const money = (n: number) => `$${n.toFixed(2)}`;
const WAY: Record<Direction, string> = { headhaul: 'Headhaul: loads out pay more than loads in', backhaul: 'Backhaul: loads out pay less than loads in', balanced: 'Balanced: loads in and out pay about the same' };
const NEED: Record<Demand, string> = { strong: 'More loads than trucks', even: 'Loads and trucks are close', weak: 'Many trucks for few loads' };

export function runMarket(input: FilterInput): FilterResult {
  const m = marketFacts(input);
  const { carrier } = input;
  const cost = carrier?.costPerMile?.perMile ?? null;
  const checks: Check[] = [];
  const suggestions: string[] = [];
  const missing: string[] = [];
  const src = m.rate ? `${rateName(m.rate)}: ${sourceText(m.rate)}${m.old ? '. This number is older than a week' : ''}${m.exact ? '' : '. No number for the city itself, so this is another place in the same state'}.` : undefined;

  checks.push({ id: 'after', question: 'Where does it take you, and what then?', verdict: m.place ? 'pass' : 'unknown', answer: m.place ? `To ${m.place}. ${m.nearby.length ? `Markets nearby: ${m.nearby.slice(0, 3).map((h) => `${h.city} (${h.miles} mi)`).join(', ')}` : m.own.count ? `You booked ${m.own.count} load${m.own.count === 1 ? '' : 's'} out of this state before` : 'Look for the next load now, not after the delivery'}` : 'The delivery city is unknown', why: m.nearby.length ? 'Straight-line miles.' : undefined });
  if (!m.place) missing.push('the delivery city');

  const out = m.rate?.outPerMile ?? null;
  if (out !== null) {
    const under = cost !== null && out < cost;
    checks.push({ id: 'earn', key: true, question: 'What do loads out of there pay?', verdict: under ? 'fail' : m.old || !m.exact || (cost !== null && out < cost * 1.1) ? 'caution' : 'pass', answer: `About ${money(out)} a mile${cost === null ? '' : under ? `, less than your cost of ${money(cost)}` : `, your cost is ${money(cost)}`}`, why: src });
    if (under) suggestions.push(`Ask for more on this load. It must also pay for a cheap or empty trip out of ${m.place}.`);
  } else {
    checks.push({ id: 'earn', key: true, question: 'What do loads out of there pay?', verdict: 'unknown', answer: m.own.average !== null ? `Unknown today. Your own ${m.own.withRate} past load${m.own.withRate === 1 ? '' : 's'} paid ${money(m.own.average)} a mile on average (${m.own.firstDate} to ${m.own.lastDate})` : 'Unknown' });
    if (m.place) missing.push(`the average rate out of ${m.place}`);
  }

  // Without a typed rate: what the state is usually like, from federal freight data.
  const usual = m.direction === null && m.demand === null ? usualMarket(lastDelivery(input.load)?.state ?? '') : null;
  if (usual) checks.push({ id: 'way', question: 'Headhaul or backhaul market?', verdict: usual.level === 'hard' ? 'caution' : 'pass', answer: usual.why, why: 'What is usual, not today’s market. Truck tons of 2023, FHWA. Type the rates out and in for today’s answer.' });
  else checks.push({ id: 'way', question: 'Headhaul or backhaul market?', verdict: m.direction === null ? 'unknown' : m.direction === 'backhaul' ? 'caution' : 'pass', answer: m.direction === null ? 'Unknown' : WAY[m.direction], why: m.direction === null ? 'Type the average rate out and the average rate in.' : `Out ${money(m.rate!.outPerMile!)}, in ${money(m.rate!.inPerMile!)}. ${src}` });
  checks.push({ id: 'balance', question: 'Supply and demand?', verdict: m.demand === null ? 'unknown' : m.demand.level === 'weak' ? 'caution' : 'pass', answer: m.demand === null ? 'Unknown' : `${NEED[m.demand.level]}: ${m.demand.perTruck} loads for each truck`, why: m.demand === null ? 'Type how many loads and trucks the load board shows there.' : `Rule of thumb: over 3 is strong for you, under 1.5 is weak. ${src}` });
  if (m.direction === null && m.demand === null && m.place) missing.push('loads and trucks there, or the rate in');

  const better = m.nearby.filter((h) => h.rate?.outPerMile && out !== null && compareMove(out, h.rate.outPerMile, h.miles * 1.2, 500, cost).worth === 'yes');
  checks.push({ id: 'triangle', question: 'Do you need a tri-haul to get out?', verdict: m.triangulate === null ? 'unknown' : m.triangulate ? 'caution' : 'pass', answer: m.triangulate === null ? (usual?.level === 'hard' ? 'Maybe. It is usually hard to get a good load out of there' : 'Unknown') : m.triangulate ? `Likely yes. ${better.length ? `Go through ${better[0].city}, ${better[0].state}, ${better[0].miles} miles away` : 'Take a short load to a stronger market first'}` : 'No, there should be good loads straight out' });
  if (usual?.level === 'hard') suggestions.push(`Find the load out of ${m.place} before you book this one, or ask for more money now.`);
  if (m.triangulate) {
    suggestions.push(better.length ? `Plan the next load from ${better[0].city}, ${better[0].state} (${money(better[0].rate!.outPerMile!)} a mile, ${sourceText(better[0].rate!)}).` : m.nearby.length ? `Look up rates for ${m.nearby.slice(0, 2).map((h) => `${h.city}, ${h.state}`).join(' and ')} in Step 2.` : 'Find the next load before you book this one.');
  }
  if (m.old) suggestions.push(`Check the rate out of ${m.place} again. Yours is older than a week.`);
  return judge('market', checks, suggestions, missing);
}

export const marketFilter: LoadFilter = { id: 'market', name: 'Market', run: runMarket };
