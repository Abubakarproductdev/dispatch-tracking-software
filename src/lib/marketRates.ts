/** What a market pays and whether it is easy to get out of. Only from numbers the dispatcher typed, with their source and date. Pure. */
import type { MarketRate, MarketRateFields } from '@/types/flow';
import type { EquipmentType } from '@/types/load';
import { codeOf, placeText, type Place } from '@/lib/places';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The newest rate for this city. When there is none, the newest one in the same state. */
export function rateFor(rates: MarketRate[], place: Place, equipment: EquipmentType | null): { rate: MarketRate; exact: boolean } | null {
  const state = codeOf(place.state);
  if (!state) return null;
  const mine = rates.filter((r) => codeOf(r.state) === state && (equipment === null || r.equipment === equipment)).sort((a, b) => b.seenOn.localeCompare(a.seenOn) || b.createdAt.localeCompare(a.createdAt));
  const city = mine.find((r) => same(r.city, place.city));
  if (city) return { rate: city, exact: true };
  return mine[0] ? { rate: mine[0], exact: false } : null;
}

export const daysOld = (date: string, today: string): number => Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`)) / 86_400_000);
/** Spot rates move every week. */
export const isOld = (r: Pick<MarketRateFields, 'seenOn'>, today: string) => daysOld(r.seenOn, today) > 7;

/** "DAT, Dec 30, 2026" */
export const sourceText = (r: Pick<MarketRateFields, 'source' | 'seenOn'>): string =>
  `${r.source.trim() || 'source not given'}, ${new Date(`${r.seenOn}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}`;

export type Direction = 'headhaul' | 'backhaul' | 'balanced';
/** Headhaul = loads out pay more than loads in. Within 5% it is balanced. */
export function direction(r: Pick<MarketRateFields, 'outPerMile' | 'inPerMile'>): Direction | null {
  if (!r.outPerMile || !r.inPerMile) return null;
  const x = r.outPerMile / r.inPerMile;
  return x >= 1.05 ? 'headhaul' : x <= 0.95 ? 'backhaul' : 'balanced';
}

export type Demand = 'strong' | 'even' | 'weak';
/** Loads for each truck. Rule of thumb: over 3 is a strong market for the truck, under 1.5 a weak one. */
export function demand(r: Pick<MarketRateFields, 'loads' | 'trucks'>): { perTruck: number; level: Demand } | null {
  if (r.loads === null || !r.trucks) return null;
  const perTruck = Math.round((r.loads / r.trucks) * 10) / 10;
  return { perTruck, level: perTruck > 3 ? 'strong' : perTruck < 1.5 ? 'weak' : 'even' };
}

export interface MoveOption {
  /** What is left on the next load from there, after the empty drive. null = the cost per mile is not known. */
  left: number | null;
  /** The pay spread over all miles, empty ones too. */
  perAllMiles: number;
  /** Dollars better (or worse) than staying. */
  gain: number;
  /** The rate that place must pay to be as good as staying. */
  needs: number | null;
  worth: 'yes' | 'close' | 'no';
}

/** Stay here, or drive empty to a better market? For a next load of the same length. */
export function compareMove(here: number, there: number, emptyMiles: number, loadMiles: number, costPerMile: number | null): MoveOption {
  const total = loadMiles + emptyMiles;
  const perAllMiles = Math.round(((there * loadMiles) / total) * 100) / 100;
  // Without a cost per mile only the pay per driven mile can be compared.
  const gain = costPerMile !== null ? (there - here) * loadMiles - costPerMile * emptyMiles : (perAllMiles - here) * total;
  const close = here * loadMiles * 0.03;
  return {
    left: costPerMile === null ? null : Math.round(there * loadMiles - costPerMile * total),
    perAllMiles, gain: Math.round(gain),
    needs: costPerMile === null ? Math.round(((here * total) / loadMiles) * 100) / 100 : Math.round((here + (costPerMile * emptyMiles) / loadMiles) * 100) / 100,
    worth: gain > close ? 'yes' : gain < -close ? 'no' : 'close',
  };
}

export const rateName = (r: MarketRateFields) => placeText(r);

/** Where real numbers come from. Truckstop's price is from its own page, DAT's from two comparison sites, all read in December 2026. */
export const RATE_SERVICES = [
  { name: 'DAT One', price: 'about $149 a month (Enhanced)', gives: 'Average paid rate per lane. Market demand maps from the Select plan, about $259.', href: 'https://www.dat.com/load-boards' },
  { name: 'Truckstop', price: '$159 a month (Pro)', gives: 'Rate insights per lane and lane planning.', href: 'https://truckstop.com/product/load-board/pricing/' },
  { name: 'DAT Trendlines', price: 'free', gives: 'Weekly US averages and loads per truck. Not per city.', href: 'https://www.dat.com/trendlines' },
];
