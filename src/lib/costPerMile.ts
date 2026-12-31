/**
 * Cost per mile, the usual way in US trucking (ATRI, OOIDA): everything the truck costs in a month,
 * divided by all the miles it drives in that month, loaded and empty. Pure.
 */
import type { CostPer, CostSheet } from '@/types/cost';

export interface CostLine {
  id: string;
  label: string;
  /** One simple line. */
  about: string;
  kind: 'fixed' | 'running';
  per: CostPer;
}

export const COST_LINES: CostLine[] = [
  { id: 'truck', kind: 'fixed', per: 'month', label: 'Truck payment', about: 'Loan or lease of the truck. Paid off? Type 0.' },
  { id: 'trailer', kind: 'fixed', per: 'month', label: 'Trailer payment', about: 'Loan or rent of the trailer.' },
  { id: 'insurance', kind: 'fixed', per: 'month', label: 'Insurance', about: 'Liability, cargo and truck damage together.' },
  { id: 'permits', kind: 'fixed', per: 'year', label: 'Permits and plates', about: 'Plates (IRP), IFTA, UCR and the yearly 2290 road tax.' },
  { id: 'office', kind: 'fixed', per: 'month', label: 'ELD, phone and office', about: 'ELD, phone, load board, bookkeeping, parking.' },
  { id: 'health', kind: 'fixed', per: 'month', label: 'Driver benefits', about: 'Health insurance and other benefits, if you pay them.' },
  { id: 'otherFixed', kind: 'fixed', per: 'month', label: 'Other fixed costs', about: 'Anything else you pay when the truck stands still.' },
  { id: 'driver', kind: 'running', per: 'mile', label: 'Driver pay', about: 'What the driver gets. The owner drives? Type what the owner wants to earn.' },
  { id: 'maintenance', kind: 'running', per: 'mile', label: 'Repairs and maintenance', about: 'Oil, service, brakes and repairs, spread over the miles.' },
  { id: 'tires', kind: 'running', per: 'mile', label: 'Tires', about: 'Price of a set of tires, divided by the miles they last.' },
  { id: 'otherRunning', kind: 'running', per: 'month', label: 'Other running costs', about: 'DEF, truck wash, scales. No tolls: they are counted per load in Step 3.' },
];

/** ATRI, "Operational Costs of Trucking: 2026 Update" (July 2026): US averages for 2025, dollars a mile. Only to compare with. */
export const US_AVERAGE = {
  source: 'ATRI, Operational Costs of Trucking, 2026 update (averages of 2025)',
  href: 'https://truckingresearch.org/about-atri/atri-research/operational-costs-of-trucking/',
  /** Without the 4.3 cents of tolls. */
  total: 2.293,
  fuel: 0.482,
  lines: { insurance: 0.106, permits: 0.008, health: 0.21, driver: 0.818, maintenance: 0.215, tires: 0.05 } as Record<string, number>,
  /** Truck and trailer payments are one number in the report. */
  payments: 0.404,
};

export const emptyCostSheet = (): CostSheet => ({ lines: {}, milesPerMonth: null, fuelPrice: null, milesPerGallon: null, emptyPercent: null });

const PER_MONTH: Record<Exclude<CostPer, 'mile'>, number> = { week: 52 / 12, month: 1, year: 1 / 12 };
const cents = (n: number) => Math.round(n * 1000) / 1000;

export interface CostResult {
  /** null = the miles are missing, or nothing is typed yet. */
  perMile: number | null;
  fixedPerMile: number | null;
  runningPerMile: number | null;
  fuelPerMile: number | null;
  /** What a parked day costs. */
  fixedPerDay: number | null;
  /** The rate each paid mile must bring, when some miles are empty. */
  perLoadedMile: number | null;
  /** Dollars a mile of each line that is counted. */
  parts: { id: string; label: string; kind: 'fixed' | 'running'; perMile: number }[];
  /** Not typed, so not counted. */
  missing: string[];
  /** Why there is no answer. Empty when there is one. */
  problem: string;
}

export function costPerMile(sheet: CostSheet): CostResult {
  const miles = sheet.milesPerMonth && sheet.milesPerMonth > 0 ? sheet.milesPerMonth : null;
  const missing: string[] = [];
  const parts: CostResult['parts'] = [];
  let fixedMonth = 0;
  let needMiles = false;
  for (const line of COST_LINES) {
    const typed = sheet.lines[line.id];
    if (!typed || typed.amount === null) {
      missing.push(line.label);
      continue;
    }
    const month = typed.per === 'mile' ? null : typed.amount * PER_MONTH[typed.per];
    if (line.kind === 'fixed') fixedMonth += month ?? typed.amount * (miles ?? 0);
    if (month !== null && month > 0 && miles === null) needMiles = true;
    const perMile = month === null ? typed.amount : miles ? month / miles : null;
    if (perMile !== null) parts.push({ id: line.id, label: line.label, kind: line.kind, perMile: cents(perMile) });
  }
  const fuel = sheet.fuelPrice !== null && sheet.milesPerGallon ? sheet.fuelPrice / sheet.milesPerGallon : null;
  if (fuel !== null) parts.push({ id: 'fuel', label: 'Fuel', kind: 'running', perMile: cents(fuel) });
  else missing.unshift('Fuel');
  const sum = (kind?: 'fixed' | 'running') => cents(parts.filter((p) => !kind || p.kind === kind).reduce((a, p) => a + p.perMile, 0));
  const problem = parts.length === 0 && !needMiles ? 'Type at least one cost.' : needMiles ? 'Type the miles a month. Without them the monthly costs cannot be spread.' : '';
  const perMile = problem ? null : Math.round(sum() * 100) / 100;
  const empty = sheet.emptyPercent !== null && sheet.emptyPercent < 100 ? sheet.emptyPercent / 100 : null;
  return {
    perMile, fixedPerMile: problem ? null : sum('fixed'), runningPerMile: problem ? null : sum('running'), fuelPerMile: fuel === null ? null : cents(fuel),
    fixedPerDay: fixedMonth > 0 ? Math.round((fixedMonth * 12) / 365) : null,
    perLoadedMile: perMile !== null && empty !== null ? Math.round((perMile / (1 - empty)) * 100) / 100 : null,
    parts, missing, problem,
  };
}
