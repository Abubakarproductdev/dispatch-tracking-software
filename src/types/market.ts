import type { DbRecord } from '@/lib/db';
import type { EquipmentType } from '@/types/load';

/** Where the dispatcher saw or heard a rate. Always typed by hand: the app has no load board or rate service. */
export type ObservationSource = 'broker_offer' | 'broker_quote' | 'load_board_seen' | 'carrier_feedback' | 'other';

/** A market note written down by a dispatcher, e.g. "Broker offered $2.40/mi Dallas → Atlanta, dry van". */
export interface MarketObservationFields {
  originCity: string;
  originState: string;
  destinationCity: string;
  destinationState: string;
  equipment: EquipmentType;
  /** Total pay offered or seen, in dollars. */
  rate: number | null;
  loadedMiles: number | null;
  /** Local date the dispatcher saw it (YYYY-MM-DD). */
  observedOn: string;
  source: ObservationSource;
  /** e.g. "many loads, few trucks", "broker would not move", "rate fell after noon". */
  note: string;
  recordedBy: string;
}

export type MarketObservation = DbRecord & MarketObservationFields;
