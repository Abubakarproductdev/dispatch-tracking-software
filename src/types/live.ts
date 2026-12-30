/** Live Traffic & Pickup ETA: from where the truck is now to the pickup, with the traffic of this moment. */
import type { LatLon, RouteHills, TripPlace } from '@/types/trip';
import type { EquipmentType } from '@/types/load';

/** What is known about the real truck. null = missing: it is not sent to HERE and shown as missing. */
export interface LiveTruck {
  heightIn: number | null;
  widthIn: number | null;
  lengthFt: number | null;
  /** Truck, trailer and freight, fully loaded. */
  grossLbs: number | null;
  /** What it weighs now. */
  currentLbs: number | null;
  /** On the heaviest axle. */
  axleLbs: number | null;
  axles: number | null;
}

export interface LiveRequest {
  from: string;
  to: string;
  truck: LiveTruck;
  /** From the truck's record, only to know if it pulls a trailer. */
  equipment: EquipmentType | null;
}

export interface LiveIncident {
  id: string;
  title: string;
  text: string;
  where: string;
  closed: boolean;
  major: boolean;
  at: LatLon;
  /** Miles from the truck, along the route. */
  milesAhead: number;
  /** When it should be over (UTC ms). */
  until: number | null;
}

export interface LiveRoute {
  id: string;
  name: string;
  miles: number;
  /** Driving time with the traffic of now. */
  driveMinutes: number;
  /** Extra minutes because of traffic. */
  delayMinutes: number;
  traffic: 'light' | 'moderate' | 'heavy';
  slowMiles: number;
  jamMiles: number;
  arriveAt: number;
  /** Legal breaks and sleep inside the arrival time (minutes), for a driver who starts fresh. */
  restMinutes: number;
  /** Lowest and highest price. null = there is a toll without a known price. */
  tollLow: number | null;
  tollHigh: number | null;
  /** Road limits this truck breaks on this way. */
  limits: string[];
  /** On the route itself. */
  incidents: LiveIncident[];
  /** Closed roads and big trouble right beside the route. null = not checked. */
  near: LiveIncident[] | null;
  /** null = no road heights. */
  hills: RouteHills | null;
  /** US states on the way, in order. */
  states: string[];
  /** The line for the map, cut where the traffic changes. */
  pieces: { level: 'free' | 'slow' | 'jam'; line: LatLon[] }[];
}

export interface LiveResponse {
  /** When the traffic was asked for (UTC ms). */
  at: number;
  from: TripPlace;
  to: TripPlace;
  /** Best first. */
  routes: LiveRoute[];
  /** Truck facts that were not known. */
  missing: string[];
  notes: string[];
}
