/**
 * Trucks and drivers: typical values per truck type, and warnings.
 */
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import { daysUntil, todayLocal } from '@/lib/carrierReadiness';
import type { EquipmentType } from '@/types/load';
import type { DriverFields, DriverPreferences, TruckAvailability, TruckFields } from '@/types/fleet';

export { EQUIPMENT_LABELS };

/** Truck types in the order the dispatcher sees them (from the dispatching notes first). */
export const EQUIPMENT_ORDER: EquipmentType[] = [
  'box_truck',
  'dry_van',
  'reefer',
  'flatbed',
  'power_only',
  'step_deck',
  'sprinter_van',
  'other',
];

/** Typical sizes per type. Only used as a starting point: always replace with the real truck's numbers. */
export const EQUIPMENT_GUIDE: Record<EquipmentType, { lengths: number[]; payloadHint: string; note: string }> = {
  box_truck: {
    lengths: [18, 22, 24, 26],
    payloadHint: 'Box trucks usually carry about 7,400–10,000 lbs',
    note: 'Most loads on load boards are available for box trucks. Check liftgate and pallet jack.',
  },
  dry_van: { lengths: [48, 53], payloadHint: 'Enter the real payload from the carrier', note: 'Enclosed trailer, no temperature control.' },
  reefer: { lengths: [48, 53], payloadHint: 'Enter the real payload from the carrier', note: 'Refrigerated trailer: enter the temperature range it can hold.' },
  flatbed: { lengths: [48, 53], payloadHint: 'Enter the real payload from the carrier', note: 'Open trailer, no roof: check tarps, chains and straps.' },
  power_only: { lengths: [], payloadHint: 'Depends on the trailer it pulls', note: 'Tractor only: hooks up to a trailer provided by the shipper/broker.' },
  step_deck: { lengths: [48, 53], payloadHint: 'Enter the real payload from the carrier', note: 'Lower deck for tall freight.' },
  sprinter_van: { lengths: [], payloadHint: 'Usually a few thousand lbs: confirm', note: 'Cargo van for small, urgent loads.' },
  other: { lengths: [], payloadHint: 'Enter the real payload from the carrier', note: '' },
};

export const TRUCK_STATUS_LABELS = {
  available: 'Available',
  on_load: 'On a load',
  out_of_service: 'Out of service',
} as const;

export const DRIVER_STATUS_LABELS = {
  available: 'Available',
  on_load: 'On a load',
  off_duty: 'Off / home time',
} as const;

const SOON_DAYS = 30;

// ---------------------------------------------------------------------------
// Trucks
// ---------------------------------------------------------------------------

export function emptyTruckFields(): TruckFields {
  return {
    carrierId: null,
    unitNumber: '',
    equipment: 'box_truck',
    status: 'available',
    plateNumber: '',
    lengthFeet: null,
    interiorLengthIn: null,
    interiorWidthIn: null,
    interiorHeightIn: null,
    maxPayloadLbs: null,
    gvwrLbs: null,
    palletSpaces: null,
    hasLiftgate: false,
    liftgateCapacityLbs: null,
    hasPalletJack: false,
    hasStrapsOrLoadBars: false,
    hasTarpsAndChains: false,
    securementTools: '',
    reeferTempMinF: null,
    reeferTempMaxF: null,
    hazmatCertified: false,
    truckType: '',
    trailerNote: '',
    equipmentList: [],
    gear: {},
    yearMake: '',
    trailerNumber: '',
    milesPerGallon: null,
    restrictions: '',
    availability: null,
    roadHeightIn: null,
    roadWidthIn: null,
    roadLengthFt: null,
    roadGrossLbs: null,
    axleCount: null,
    baseLocation: '',
    maxRadiusOrLanes: '',
    returnHomeNote: '',
    minTargetPerTotalMile: null,
    operatingCostPerMile: null,
    notes: '',
  };
}

export const NO_AVAILABILITY: TruckAvailability = { location: '', loaded: 'unknown', availableAt: null, destination: '', haulLength: [], driveHoursLeft: null, dutyHoursLeft: null, cycleHoursLeft: null, note: '', updatedAt: '', updatedBy: '' };

/** Older trucks only had a tick box. A tick meant yes; no tick could also mean that nobody asked, so it becomes unknown. */
function gearFromOldAnswers(truck: TruckFields): TruckFields['gear'] {
  const has = [...truck.equipmentList, truck.hasLiftgate && 'Liftgate', truck.hasPalletJack && 'Pallet jack'];
  return Object.fromEntries(has.filter((g): g is string => Boolean(g)).map((g) => [g, 'yes']));
}

export function withTruckDefaults(saved: Partial<TruckFields>): TruckFields {
  const truck = { ...emptyTruckFields(), ...saved };
  return { ...truck, gear: saved.gear ?? gearFromOldAnswers(truck) };
}

/** e.g. "Unit 104 — 26ft Box / Straight Truck" */
export function truckLabel(truck: Pick<TruckFields, 'unitNumber' | 'lengthFeet' | 'equipment'>): string {
  const size = truck.lengthFeet ? `${truck.lengthFeet}ft ` : '';
  const unit = truck.unitNumber.trim() || 'Unnamed truck';
  return `${unit} — ${size}${EQUIPMENT_LABELS[truck.equipment]}`;
}

/** Things to fix or watch on a truck. Unknown values are reported, never guessed. */
export function getTruckWarnings(truck: TruckFields): string[] {
  const warnings: string[] = [];
  if (!truck.carrierId) warnings.push('No carrier selected');
  if (!truck.unitNumber.trim()) warnings.push('Unit number missing');
  if (truck.status === 'out_of_service') warnings.push('Out of service: do not book');
  if (truck.maxPayloadLbs === null && truck.equipment !== 'power_only') {
    warnings.push('Max payload unknown: weight checks cannot run');
  }
  if (truck.lengthFeet === null && truck.equipment !== 'power_only') {
    warnings.push('Length unknown');
  }
  if (truck.equipment === 'reefer' && (truck.reeferTempMinF === null || truck.reeferTempMaxF === null)) {
    warnings.push('Reefer temperature range unknown');
  }
  if (truck.hasLiftgate && truck.liftgateCapacityLbs === null) {
    warnings.push('Liftgate capacity unknown');
  }
  return warnings;
}

// ---------------------------------------------------------------------------
// Drivers
// ---------------------------------------------------------------------------

export function emptyPreferences(): DriverPreferences {
  return { destinations: [], avoid: [], lanes: [], tripStyle: 'unknown', homeBy: null, maxDaysOut: null, minRatePerMile: null, maxEmptyMiles: null, maxTripMiles: null, touchFreight: 'unknown' };
}

export function emptyDriverFields(): DriverFields {
  return {
    name: '',
    phone: '',
    email: '',
    carrierId: null,
    assignedTruckId: null,
    status: 'available',
    cdlClass: 'unknown',
    cdlState: '',
    cdlExpiresOn: null,
    medicalCardExpiresOn: null,
    tankerEndorsement: false,
    hazmatEndorsement: false,
    homeBase: '',
    preferences: emptyPreferences(),
    notes: '',
  };
}

export function withDriverDefaults(saved: Partial<DriverFields>): DriverFields {
  return { ...emptyDriverFields(), ...saved, preferences: { ...emptyPreferences(), ...saved.preferences } };
}

function expiryWarning(label: string, date: string | null, today: string): string | null {
  if (!date) return null;
  const days = daysUntil(date, today);
  if (days < 0) return `${label} expired on ${date}`;
  if (days <= SOON_DAYS) return `${label} expires in ${days} day${days === 1 ? '' : 's'} (${date})`;
  return null;
}

/**
 * Things to fix or watch on a driver. These are reminders from what the carrier told you,
 * not an official driver-qualification check.
 */
export function getDriverWarnings(
  driver: DriverFields,
  assignedTruck: (TruckFields & { id: string }) | null,
  today: string = todayLocal()
): string[] {
  const warnings: string[] = [];
  if (!driver.phone.trim()) warnings.push('Phone number missing');
  if (!driver.carrierId) warnings.push('No carrier selected');
  if (!driver.assignedTruckId) warnings.push('No truck assigned');
  if (assignedTruck && driver.carrierId && assignedTruck.carrierId !== driver.carrierId) {
    warnings.push('Assigned truck belongs to a different carrier');
  }
  if (driver.cdlClass === 'unknown') warnings.push('CDL class not confirmed');
  for (const w of [
    expiryWarning('CDL', driver.cdlExpiresOn, today),
    expiryWarning('Medical card', driver.medicalCardExpiresOn, today),
  ]) {
    if (w) warnings.push(w);
  }
  if (assignedTruck?.hazmatCertified && !driver.hazmatEndorsement) {
    warnings.push('Truck is set up for hazmat but driver has no hazmat endorsement');
  }
  return warnings;
}
