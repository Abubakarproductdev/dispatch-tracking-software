/** What the eight workflow steps write on a load, on top of the load details themselves. */
import type { AiAnswer } from '@/types/ai';
import type { DbRecord } from '@/lib/db';
import type { EquipmentType, YesNoUnknown } from '@/types/load';

/** A place as the map service found it. */
export interface FoundPlace {
  label: string;
  exact: boolean;
  lat: number;
  lon: number;
  timeZone: string;
}

export interface LoadFlow {
  /** The furthest workflow step this load was moved to. */
  movedTo: string;
  /** The rate on the load board, before the call. */
  postedRate: number | null;
  rateAgreedAt: string | null;
  /** Tolls typed by hand. They win over the map's price. */
  tolls: number | null;
  /** A wait of a night or more, and what the broker pays for all of it. */
  layover: YesNoUnknown;
  layoverPay: number | null;
  extraStopPay: number | null;
  /** Money for this trip only: lumper that is not paid back, dispatch fee, factoring fee… */
  otherCosts: number | null;
  /** Driving hours the driver has left today. null = a full day is counted. */
  driveHoursLeft: number | null;
  /** The addresses the route was worked out with. When they change, its miles no longer count. */
  routeKey: string;
  /** Map places by the address as it was typed. */
  places: Record<string, FoundPlace>;
  /** From the last delivery to the driver's home. */
  home: { key: string; miles: number; minutes: number } | null;
  /** Answers of the broker that have no field of their own. */
  answers: Record<string, string>;
  driver: { answer: 'accepted' | 'rejected' | null; notes: string; at: string | null };
  packet: { sendTo: string; notes: string };
  /** What the rate confirmation says, by row. */
  rc: Record<string, { same: boolean | null; value: string }>;
  rcNotes: string;
  /** Extra words for the driver. */
  driverNotes: string;
  /** What the AI said about this load. Only counts while its key still fits the load. */
  ai: AiAnswer | null;
}

/** What one market pays, as the dispatcher saw it somewhere. Always typed by hand: no live rate service is connected. */
export interface MarketRateFields {
  city: string;
  state: string;
  equipment: EquipmentType;
  /** Average pay of loads that leave this place, dollars a loaded mile. */
  outPerMile: number | null;
  /** Average pay of loads that come here. */
  inPerMile: number | null;
  /** How many loads and trucks the board shows here. */
  loads: number | null;
  trucks: number | null;
  seenOn: string;
  /** "DAT", "Truckstop", "a broker"… */
  source: string;
  note: string;
}
export type MarketRate = DbRecord & MarketRateFields;
