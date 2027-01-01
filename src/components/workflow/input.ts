import type { FilterInput } from '@/lib/filters';
import type { LoadTools } from './parts';

/** Everything the filters look at, from the active records. */
export function inputOf(w: Pick<LoadTools, 'load' | 'carrier' | 'truck' | 'driver' | 'market_rates' | 'loads'>, now: number): FilterInput {
  return { load: w.load!, carrier: w.carrier, truck: w.truck, driver: w.driver, rates: w.market_rates, loads: w.loads, now };
}
