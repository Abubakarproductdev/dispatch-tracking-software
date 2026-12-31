/** The kinds of records the app keeps. Each later plan step fills one of these in. */
export const COLLECTIONS = [
  'carriers',
  'drivers',
  'trucks',
  'brokers',
  'loads',
  'problems',
  'invoices',
  'documents',
  'calls',
  'market_observations',
  'market_rates',
] as const;

export type CollectionName = (typeof COLLECTIONS)[number];

export function isCollectionName(value: string): value is CollectionName {
  return (COLLECTIONS as readonly string[]).includes(value);
}
