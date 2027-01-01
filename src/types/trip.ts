/** "Route and time": what the app works out from a truck type, where the truck is, and the load's addresses. */
import type { SavedRoutePlan } from '@/types/weather';

export type LatLon = [number, number];

export type TruckKind = 'semi' | 'hotshot' | 'box' | 'van';

/** An address as the map service found it. */
export interface TripPlace {
  label: string;
  /** true = a street address or a point. false = only the city or ZIP, so the time can be off. */
  exact: boolean;
  /** The map found something a bit different from what was typed, e.g. another state. */
  unsure?: true;
  lat: number;
  lon: number;
  timeZone: string;
}

export interface TripPartView {
  kind: 'drive' | 'break' | 'rest' | 'restart' | 'work' | 'wait';
  start: number;
  end: number;
}

/** A long steep part of a route. */
export interface RouteHill {
  down: boolean;
  /** Miles from the start of the route. */
  from: number;
  miles: number;
  /** Average grade in percent. */
  grade: number;
  /** The steepest mile of it. */
  steepest: number;
  /** Feet climbed or dropped. */
  feet: number;
  /** A downhill that is hard on the brakes. */
  hard: boolean;
  /** "I-70, CO" */
  where: string;
  /** The nearest town. Empty = not known. */
  near: string;
  at: LatLon;
}

/** Climbs and drops of a route, from HERE's road heights. */
export interface RouteHills {
  /** Feet of all climbs, and of all drops. */
  up: number;
  down: number;
  highest: number;
  highestMile: number;
  highestNear: string;
  highestAt: LatLon;
  /** Road height in feet at evenly spaced places, for the chart. */
  profile: number[];
  steep: RouteHill[];
}

/** One way to drive from the pickup to the delivery, with everything found about it. */
export interface TripRoute {
  driveMinutes: number;
  /** Extra minutes because of traffic at that hour. */
  delayMinutes: number;
  /** Lowest and highest price of all tolls together (toll tag or cash). null = the price is not known. */
  tollLow: number | null;
  tollHigh: number | null;
  arriveAt: number;
  /** Minutes left before the delivery time ends. Negative = late. null = no delivery time. */
  spare: number | null;
  /** Miles with ice, snow or slush expected at the hour the truck is there. null = the weather is not known. */
  icyMiles: number | null;
  /** Road limits this truck breaks here (low bridge, weight). */
  limits: string[];
  /** Trouble on the way: crashes, closures, road work, bad weather. Worst first. */
  trouble: { level: 'red' | 'amber'; text: string; kind?: 'road' | 'weather' }[];
  /** null = no road heights. Missing on routes from before this was added. */
  hills?: RouteHills | null;
  /** US states on the way, in order. */
  states?: string[];
  /** Miles in each state, for truck mile taxes. Missing on older routes. */
  stateMiles?: Record<string, number>;
  /** What this route is best at, e.g. "Fastest". */
  tags: string[];
  /** Running cost of the miles, plus tolls. */
  cost: number;
  parts: TripPartView[];
  /** A thinned line, only for the small drawing. */
  line: LatLon[];
}

/** The answer for the whole trip, saved on the load. */
export interface TripAnswer {
  /** Made from everything that went in. When the load changes, the key no longer fits. */
  key: string;
  at: string;
  kind: TruckKind;
  from: string;
  driveHoursLeft: number | null;
  truck: TripPlace;
  pickup: TripPlace;
  delivery: TripPlace;
  leaveAt: number;
  emptyMiles: number;
  emptyMinutes: number;
  pickupArriveAt: number;
  /** null = the load has no pickup time. */
  pickupDueAt: number | null;
  pickupSpare: number | null;
  deliveryDueAt: number | null;
  /** Why the first route is the best one. */
  why: string[];
  /** Plain words about anything that could not be checked. */
  notes: string[];
}

export interface TripStopInput {
  address: string;
  city: string;
  state: string;
  zip: string;
  /** UTC ms, or null when the load has no time. */
  openAt: number | null;
  dueAt: number | null;
}

export interface TripRequest {
  key: string;
  kind: TruckKind;
  /** Real outside size of the truck, when its record has it. */
  size: { heightIn: number | null; widthIn: number | null; lengthFt: number | null; grossLbs: number | null; axles: number | null };
  from: string;
  stops: TripStopInput[];
  driveHoursLeft: number | null;
  /** When the truck can leave (UTC ms). null = now. */
  leaveAt: number | null;
  costPerMile: number | null;
  hazmat: boolean;
  by: string;
}

export interface FoundRoute {
  id: string;
  name: string;
  miles: number;
  facts: TripRoute;
  weather: SavedRoutePlan | null;
}

export interface TripResponse {
  trip: TripAnswer;
  /** Best first. */
  routes: FoundRoute[];
}
