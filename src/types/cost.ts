/** The cost-per-mile sheet of a carrier. */
export type CostPer = 'week' | 'month' | 'year' | 'mile';
export interface CostSheet {
  /** By line id. An amount of null = not known, and it is not counted. */
  lines: Record<string, { amount: number | null; per: CostPer }>;
  /** All miles of one truck in a month, loaded and empty. */
  milesPerMonth: number | null;
  /** Dollars per gallon. */
  fuelPrice: number | null;
  milesPerGallon: number | null;
  /** Of 100 miles, how many are empty. */
  emptyPercent: number | null;
}
