/** The truck types to pick from, with the outside size and weight the route is planned for. */
import type { TripRequest, TruckKind } from '@/types/trip';
import type { EquipmentType } from '@/types/load';

export interface TruckSize {
  /** "truck" = truck roads, truck limits and truck tolls. A cargo van drives and pays like a car. */
  mode: 'truck' | 'car';
  heightIn: number;
  widthIn: number;
  lengthFt: number;
  grossLbs: number;
  axles: number;
  trailers: number;
  /** Fastest speed counted with. Lower legal limits always win. */
  topMph: number;
}

/** What a route request may say about the truck. null = not known: it is left out, never guessed. */
export interface RouteTruck {
  mode: 'truck' | 'car';
  heightIn: number | null;
  widthIn: number | null;
  lengthFt: number | null;
  grossLbs: number | null;
  axles: number | null;
  trailers: number | null;
  topMph: number | null;
  /** What the truck weighs now. Without it HERE counts with the full weight. */
  currentLbs?: number | null;
  /** Weight on the heaviest axle. */
  axleLbs?: number | null;
}

/** Full legal size, so a route never depends on the truck being smaller than it may be. */
export const TRUCKS: Record<TruckKind, TruckSize & { label: string }> = {
  semi: { label: 'Semi, 53 ft trailer', mode: 'truck', heightIn: 162, widthIn: 102, lengthFt: 72, grossLbs: 80000, axles: 5, trailers: 1, topMph: 65 },
  hotshot: { label: 'Hotshot with trailer', mode: 'truck', heightIn: 162, widthIn: 102, lengthFt: 65, grossLbs: 40000, axles: 5, trailers: 1, topMph: 65 },
  box: { label: 'Box truck, 26 ft', mode: 'truck', heightIn: 156, widthIn: 102, lengthFt: 35, grossLbs: 26000, axles: 2, trailers: 0, topMph: 65 },
  van: { label: 'Cargo van', mode: 'car', heightIn: 110, widthIn: 81, lengthFt: 24, grossLbs: 9300, axles: 2, trailers: 0, topMph: 70 },
};

export const TRUCK_KINDS = Object.keys(TRUCKS) as TruckKind[];

export function kindOf(equipment: EquipmentType | null | undefined): TruckKind {
  return equipment === 'box_truck' ? 'box' : equipment === 'sprinter_van' ? 'van' : 'semi';
}

/** The usual size of this type, with the truck's own numbers where its record has them. */
export function sizeOf(kind: TruckKind, own?: TripRequest['size'] | null): TruckSize {
  const t = TRUCKS[kind];
  return {
    ...t,
    heightIn: own?.heightIn || t.heightIn, widthIn: own?.widthIn || t.widthIn, lengthFt: own?.lengthFt || t.lengthFt,
    grossLbs: own?.grossLbs || t.grossLbs, axles: own?.axles || t.axles,
  };
}

/** "13 ft 6 in high · 80,000 lbs · 5 axles · up to 65 mph" */
export function sizeText(s: TruckSize): string {
  const inches = Math.round(s.heightIn % 12);
  return [`${Math.floor(s.heightIn / 12)} ft${inches ? ` ${inches} in` : ''} high`, `${s.grossLbs.toLocaleString('en-US')} lbs`, `${s.axles} axles`, `up to ${s.topMph} mph`].join(' · ');
}
