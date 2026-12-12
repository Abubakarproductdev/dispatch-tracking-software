export type LatLon = [lat: number, lon: number];

export interface RoutePlace {
  label: string;
  street: string;
  city: string;
  state: string;
  zip: string;
}

export interface FoundPlace {
  label: string;
  lat: number;
  lon: number;
  /** "address" = the exact address was found; "city" = only the middle of the city. */
  precision: 'address' | 'city';
}

/** Outside size of truck + trailer. All needed, otherwise low bridges and weight limits cannot be avoided. */
export interface TruckSize {
  heightIn: number | null;
  widthIn: number | null;
  lengthFt: number | null;
  grossLbs: number | null;
  axles: number | null;
}

export interface RouteNotice {
  /** true = the route breaks a truck limit and must not be used as it is. */
  critical: boolean;
  text: string;
  at: LatLon | null;
  driveMinute: number | null;
}

export interface RouteToll {
  name: string;
  system: string;
  at: LatLon | null;
  driveMinute: number | null;
  /** Cheapest and dearest way to pay (transponder vs. cash / by mail), in US dollars. null = price not given. */
  low: number | null;
  high: number | null;
}

export interface RouteState {
  state: string;
  miles: number;
  fromMinute: number;
}

export interface TruckRoute {
  id: string;
  points: LatLon[];
  /** Driving minutes since the start, one for each point. */
  minutes: number[];
  miles: number;
  driveMinutes: number;
  /** Length of each leg (between stops). */
  legs: { miles: number; driveMinutes: number }[];
  states: RouteState[];
  tolls: RouteToll[];
  notices: RouteNotice[];
}

export interface PlanRequest {
  places: RoutePlace[];
  size: TruckSize;
  hazmat: string;
  /** UTC ISO time the truck leaves the first place. */
  departAt: string | null;
}

export interface PlanResponse {
  places: (FoundPlace | null)[];
  /** null when no truck-routing service is connected or the truck size is missing. */
  routes: TruckRoute[] | null;
  /** Why there is no route, in plain words. */
  message: string | null;
}

export interface WeatherAlert {
  event: string;
  severity: string;
  headline: string;
  starts: string | null;
  ends: string | null;
}

export interface PointWeather {
  /** Nearest town, from the weather service. */
  place: string;
  state: string;
  timeZone: string;
  now: { text: string; tempF: number | null; windMph: number | null; station: string; at: string } | null;
  /** Forecast for the hour the truck is there. null = too far ahead or not available. */
  forecast: { startsAt: string; tempF: number; windMph: number | null; rainChance: number | null; text: string } | null;
  alerts: WeatherAlert[];
}

export interface RoadEvent {
  id: string;
  source: string;
  kind: 'closure' | 'incident' | 'roadwork' | 'winter';
  road: string;
  text: string;
  at: LatLon | null;
  fullClosure: boolean;
  updatedAt: string | null;
}

export interface RoadsResponse {
  events: RoadEvent[];
  /** Sources that were really checked, e.g. "Georgia 511". */
  checked: string[];
  /** Sources that failed, in plain words. */
  failed: string[];
}
