/** Filter 2: what is left after every cost, and each cost is counted once. */
import { US_AVERAGE, costPerMile } from '@/lib/costPerMile';
import { cityOf, milesOf, pickupsOf, routeOf, stopAddress, type Miles } from '@/lib/loads';
import { straightMiles } from '@/lib/places';
import { mileTax } from '@/lib/knowledge';
import { TRUCKS, kindOf } from '@/lib/routing/trucks';
import type { Carrier } from '@/types/carrier';
import type { Truck } from '@/types/fleet';
import type { LoadRecord } from '@/types/loadRecord';
import type { RouteHills } from '@/types/trip';
import { judge, type Check, type FilterInput, type FilterResult, type LoadFilter } from './types';

const usd = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
const perMile = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`;
const round = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Hills
// ---------------------------------------------------------------------------

/** A gallon of diesel holds about 137,381 Btu (EIA). A truck engine turns about 42% of it into pull. */
const PULL_PER_GALLON = 137_381 * 778.17 * 0.42;
/** On about 1.2% down a loaded truck keeps its speed without fuel. What is steeper than that is lost in the brakes. */
const FREE_GRADE = 1.2;
/** Empty tractor and trailer, about. */
const EMPTY_LBS: Record<string, number> = { semi: 35_000, hotshot: 17_000, box: 14_000, van: 6_000 };

export interface HillCost {
  word: 'flat' | 'rolling hills' | 'mountains';
  feetUp: number;
  /** Fuel more than on a flat road. An estimate. */
  gallons: number;
  dollars: number | null;
  weight: number;
}
/** Climbing costs fuel, and rolling down gives most of it back. Only what goes into the brakes on steep parts is lost. */
export function hillCost(hills: RouteHills, miles: number, weight: number, fuelPrice: number | null): HillCost {
  const lost = hills.steep.filter((h) => h.down && h.grade > FREE_GRADE).reduce((a, h) => a + h.feet * ((h.grade - FREE_GRADE) / h.grade), 0);
  const gallons = Math.round(((weight * lost) / PULL_PER_GALLON) * 10) / 10;
  const per100 = miles > 0 ? (hills.up / miles) * 100 : 0;
  return { word: hills.steep.some((h) => h.miles >= 2) || per100 > 3500 ? 'mountains' : per100 > 1500 ? 'rolling hills' : 'flat', feetUp: hills.up, gallons, dollars: fuelPrice === null ? null : Math.round(gallons * fuelPrice), weight };
}

// ---------------------------------------------------------------------------
// The sum
// ---------------------------------------------------------------------------

export interface MoneyLine { id: string; label: string; amount: number; how: string }
export interface Profit {
  miles: Miles;
  rate: number | null;
  income: MoneyLine[];
  costs: MoneyLine[];
  /** null = the rate, the miles or the cost per mile is not known. */
  total: number | null;
  perMile: number | null;
  /** The rate over all miles, empty ones too. */
  realRate: number | null;
  loadedRate: number | null;
  /** The rate that leaves nothing. */
  breakEven: number | null;
  /** Costs that exist or may exist, but have no number. */
  notCounted: string[];
  hills: HillCost | null;
  tolls: { amount: number | null; how: string; inCost: boolean };
}

export function profitOf(load: LoadRecord, carrier: Carrier | null, truck: Truck | null): Profit {
  const miles = milesOf(load);
  const flow = load.flow!;
  const cost = carrier?.costPerMile ?? null;
  const rate = load.call.rate.brokerBaseRate;
  const found = routeOf(load);
  const income: MoneyLine[] = [];
  const costs: MoneyLine[] = [];
  const notCounted: string[] = [];

  if (rate !== null) income.push({ id: 'rate', label: 'Rate', amount: rate, how: 'What the broker pays' });
  if (flow.layover === 'yes' && flow.layoverPay !== null) income.push({ id: 'layover', label: 'Layover pay', amount: flow.layoverPay, how: 'Typed by you' });
  if (load.call.stops.length > 2 && flow.extraStopPay !== null) income.push({ id: 'extraStops', label: 'Extra stop pay', amount: flow.extraStopPay, how: 'Typed by you' });

  const known = miles.known > 0;
  if (miles.empty === null) notCounted.push('empty miles');
  if (cost && known && miles.loaded !== null) costs.push({ id: 'miles', label: 'Running the truck', amount: round(cost.perMile * miles.known), how: `${miles.known.toLocaleString('en-US')} miles × ${perMile(cost.perMile)}. Fuel, driver, truck and repairs are in it` });

  // Tolls: the typed number wins over the map. Not counted again when they are already in the cost per mile.
  const mapTolls = found?.route.facts.tollHigh ?? null;
  const tolls = { amount: flow.tolls ?? mapTolls, how: flow.tolls !== null ? 'Typed by you' : mapTolls !== null ? `HERE toll price, ${found!.route.name}` : '', inCost: cost?.tollsIncluded === 'yes' };
  if (tolls.amount === null) {
    if (!tolls.inCost) notCounted.push('tolls');
  } else if (!tolls.inCost && tolls.amount > 0) costs.push({ id: 'tolls', label: 'Tolls', amount: tolls.amount, how: tolls.how });

  // Hills: only the fuel above normal, because normal fuel is in the cost per mile.
  const kind = kindOf(truck?.equipment ?? load.call.loadBasics.equipmentRequired);
  const cargo = load.call.freight.totalWeightLbs;
  const weight = cargo === null ? truck?.roadGrossLbs ?? TRUCKS[kind].grossLbs : EMPTY_LBS[kind] + cargo;
  const h = found?.route.facts.hills;
  const hills = h && found?.route.miles ? hillCost(h, found.route.miles, weight, carrier?.costSheet?.fuelPrice ?? null) : null;
  if (hills?.dollars) costs.push({ id: 'hills', label: 'Extra fuel for hills', amount: hills.dollars, how: `Estimate: ${hills.gallons} gallons more than on a flat road` });
  else if (hills && hills.gallons >= 1 && hills.dollars === null) notCounted.push(`extra fuel for hills (about ${hills.gallons} ${hills.gallons === 1 ? 'gallon' : 'gallons'}, the fuel price is unknown)`);
  if (flow.otherCosts !== null && flow.otherCosts > 0) costs.push({ id: 'other', label: 'Other costs', amount: flow.otherCosts, how: 'Typed by you' });

  const sum = (lines: MoneyLine[]) => lines.reduce((a, l) => a + l.amount, 0);
  const can = rate !== null && cost !== null && miles.loaded !== null;
  const total = can ? round(sum(income) - sum(costs)) : null;
  return {
    miles, rate, income, costs, total, perMile: total !== null && known ? round(total / miles.known) : null,
    realRate: rate !== null && miles.total ? round(rate / miles.total) : null, loadedRate: rate !== null && miles.loaded ? round(rate / miles.loaded) : null,
    breakEven: cost !== null && miles.loaded !== null ? Math.ceil(sum(costs) - sum(income.filter((l) => l.id !== 'rate'))) : null,
    notCounted, hills, tolls,
  };
}

// ---------------------------------------------------------------------------
// Several pickups: is the next one on the way?
// ---------------------------------------------------------------------------

export interface PickupWay { extraMiles: number; back: boolean; from: string; to: string }
/** Straight-line check for each next pickup: how much longer the trip gets by going there. null = a place is not on the map yet. */
export function pickupWays(load: LoadRecord): PickupWay[] | null {
  const picks = pickupsOf(load);
  const at = (s: (typeof picks)[number] | undefined) => (s ? load.flow?.places[stopAddress(s).toLowerCase()] : undefined);
  const drop = at([...load.call.stops].reverse().find((s) => s.type === 'delivery'));
  if (picks.length < 2) return [];
  if (!drop || picks.some((p) => !at(p))) return null;
  return picks.slice(1).map((p, i) => {
    const [a, b] = [at(picks[i])!, at(p)!];
    const direct = straightMiles(a, drop);
    return { extraMiles: Math.round(straightMiles(a, b) + straightMiles(b, drop) - direct), back: straightMiles(b, drop) > direct, from: cityOf(picks[i]), to: cityOf(p) };
  });
}

// ---------------------------------------------------------------------------
// The filter
// ---------------------------------------------------------------------------

export function runProfit({ load, carrier, truck, driver }: FilterInput): FilterResult {
  const p = profitOf(load, carrier, truck);
  const flow = load.flow!;
  const checks: Check[] = [];
  const suggestions: string[] = [];
  const missing: string[] = [];
  if (p.rate === null) missing.push('the rate');
  if (!carrier?.costPerMile) missing.push('the cost per mile');
  if (p.miles.loaded === null) missing.push('the loaded miles');
  if (p.miles.empty === null) missing.push('the empty miles to the pickup');

  // The answer
  if (p.total === null) checks.push({ id: 'profit', key: true, question: 'Is it profitable?', verdict: 'unknown', answer: `Unknown. Missing: ${missing.slice(0, 3).join(', ')}` });
  else {
    const thin = p.rate! > 0 && p.total / p.rate! < 0.1;
    checks.push({
      id: 'profit', key: true, question: 'Is it profitable?', verdict: p.total < 0 ? 'fail' : thin || p.miles.empty === null ? 'caution' : 'pass',
      answer: p.total < 0 ? `It loses ${usd(-p.total)}` : `${usd(p.total)} profit, ${perMile(p.perMile!)} a mile${thin ? '. That is under 10% of the rate' : ''}`,
      why: p.notCounted.length ? `Not counted, because it is unknown: ${p.notCounted.join(', ')}.` : undefined,
    });
    if (p.total < 0) suggestions.push(`Ask for at least ${usd(p.breakEven!)}. Under that the truck loses money.`);
    else if (thin) suggestions.push(`Ask for more: ${usd(Math.ceil(p.breakEven! / 0.9))} leaves 10% profit.`);
  }

  // Rate with empty miles
  const low = driver?.preferences.minRatePerMile ?? null;
  if (p.realRate === null) checks.push({ id: 'rate', question: 'What is the real rate, with the empty miles?', verdict: 'unknown', answer: p.loadedRate !== null ? `${perMile(p.loadedRate)} a loaded mile. The empty miles are unknown` : 'Unknown' });
  else checks.push({ id: 'rate', question: 'What is the real rate, with the empty miles?', verdict: low !== null && p.realRate < low ? 'caution' : 'pass', answer: `${perMile(p.realRate)} a mile${low !== null && p.realRate < low ? `. The driver wants at least ${perMile(low)}` : ''}`, why: `${usd(p.rate!)} ÷ ${p.miles.total!.toLocaleString('en-US')} miles (${p.miles.empty} empty + ${p.miles.loaded} loaded). Paid miles only: ${perMile(p.loadedRate!)}.` });

  // Tolls
  if (p.tolls.amount === null) {
    checks.push({ id: 'tolls', question: 'Are there tolls?', verdict: 'unknown', answer: 'Unknown' });
    missing.push('the tolls (work out the route, or type them)');
  } else checks.push({ id: 'tolls', question: 'Are there tolls?', verdict: 'pass', answer: p.tolls.amount === 0 ? 'No tolls' : `${usd(p.tolls.amount)} of tolls`, why: `${p.tolls.how}.${p.tolls.inCost ? ' Not counted again: tolls are already in this cost per mile.' : carrier?.costPerMile?.tollsIncluded === 'unknown' && p.tolls.amount > 0 ? ' If tolls are already in your cost per mile, say so in Step 1. Else they count twice.' : ''}` });

  // Truck mile taxes: shown, not counted, because many carriers have them in their cost per mile.
  const tax = mileTax(routeOf(load)?.route.facts.stateMiles, kindOf(truck?.equipment ?? load.call.loadBasics.equipmentRequired));
  if (tax && tax.dollars >= 5) checks.push({ id: 'tax', question: 'Are there truck mile taxes?', verdict: 'pass', answer: `Up to ${usd(tax.dollars)}`, why: `${tax.parts.join(', ')}, at 80,000 lbs. Not in the calculation. Is it in your cost per mile? If not, add it to “Other costs”.` });

  // Stops
  const picks = pickupsOf(load).length;
  const drops = load.call.stops.length - picks;
  const ways = pickupWays(load);
  const stopsText = `${picks} pickup${picks === 1 ? '' : 's'}, ${drops} deliver${drops === 1 ? 'y' : 'ies'}`;
  if (picks > 1 && ways === null) checks.push({ id: 'stops', question: 'How many stops?', verdict: 'unknown', answer: `${stopsText}. Work out the route to see if they lie on the way` });
  else if (picks > 1) {
    const back = ways!.filter((w) => w.back || w.extraMiles > 50);
    checks.push({ id: 'stops', question: 'How many stops?', verdict: back.length ? 'caution' : 'pass', answer: `${stopsText}. ${back.length ? `${back[0].to} is ${back[0].back ? 'the wrong way' : 'a detour'}: about ${back[0].extraMiles} miles more` : 'The pickups lie on the way'}`, why: `Straight-line check. ${p.miles.loaded === null ? 'The total miles are unknown.' : `All stops together: ${p.miles.loaded.toLocaleString('en-US')} loaded miles, and they are in the cost.`}` });
    if (flow.extraStopPay === null) suggestions.push('Ask the broker to pay for the extra stop.');
  } else checks.push({ id: 'stops', question: 'How many stops?', verdict: 'pass', answer: stopsText });

  // Layover
  const day = carrier?.costSheet ? costPerMile(carrier.costSheet).fixedPerDay : null;
  if (flow.layover === 'yes') {
    checks.push({ id: 'layover', question: 'Is there a layover?', verdict: flow.layoverPay === null || (day !== null && flow.layoverPay < day) ? 'caution' : 'pass', answer: flow.layoverPay === null ? 'Yes, but the fee is unknown' : `Yes, it pays ${usd(flow.layoverPay)}`, why: day === null ? undefined : `A parked day costs this truck about ${usd(day)} in fixed costs. It is not taken off again: fixed costs are in the cost per mile.` });
    if (flow.layoverPay === null) suggestions.push('Ask what the layover pays, before you book.');
  } else checks.push({ id: 'layover', question: 'Is there a layover?', verdict: flow.layover === 'no' ? 'pass' : 'unknown', answer: flow.layover === 'no' ? 'No' : 'Unknown' });

  // Hills
  if (!p.hills) checks.push({ id: 'hills', question: 'Flat or uphill?', verdict: 'unknown', answer: 'Unknown. Work out the route to see it' });
  else checks.push({
    id: 'hills', question: 'Flat or uphill?', verdict: 'pass', answer: `${p.hills.word === 'flat' ? 'Mostly flat' : p.hills.word === 'mountains' ? 'Mountains' : 'Rolling hills'}, ${p.hills.feetUp.toLocaleString('en-US')} feet of climbing${p.hills.gallons >= 1 ? `, about ${p.hills.gallons} ${p.hills.gallons === 1 ? 'gallon' : 'gallons'} more fuel${p.hills.dollars !== null ? ` (${usd(p.hills.dollars)})` : ''}` : ''}`,
    why: `Road heights from HERE. The fuel is an estimate for ${p.hills.weight.toLocaleString('en-US')} lbs, on top of normal fuel. ${p.hills.word === 'mountains' ? 'Steep hills also wear brakes. No reliable price exists for that, so it is not counted.' : 'Extra wear is small and not counted.'}`,
  });
  if (carrier?.costPerMile && carrier.costPerMile.perMile < 1) suggestions.push(`The cost of ${perMile(carrier.costPerMile.perMile)} a mile looks low. The US average is ${perMile(US_AVERAGE.total)} (ATRI). Check that fuel and driver pay are in it.`);
  return judge('profit', checks, suggestions, missing);
}

export const profitFilter: LoadFilter = { id: 'profit', name: 'Profit', run: runProfit };
