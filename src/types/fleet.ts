import type { DbRecord } from '@/lib/db';
import type { YesNoUnknown } from '@/types/carrier';
import type { EquipmentType } from '@/types/load';

export type TruckStatus = 'available' | 'on_load' | 'out_of_service';

/** Where the truck is and when it is free, as last told by the carrier or driver. */
export interface TruckAvailability {
  location: string;
  loaded: 'unknown' | 'empty' | 'loaded';
  /** When it can take the next load (UTC), or null when unknown. */
  availableAt: string | null;
  destination: string;
  haulLength: string[];
  /** Hours the DRIVER said are left (from the ELD). Never worked out from GPS. */
  driveHoursLeft: number | null;
  dutyHoursLeft: number | null;
  cycleHoursLeft: number | null;
  note: string;
  updatedAt: string;
  updatedBy: string;
}

/**
 * A truck (with its trailer, if any). The equipment fields match Module 1's
 * TruckProfile, so the Call Desk can use these trucks directly.
 */
export interface TruckFields {
  carrierId: string | null;
  unitNumber: string;
  equipment: EquipmentType;
  status: TruckStatus;
  plateNumber: string;

  lengthFeet: number | null;
  interiorLengthIn: number | null;
  interiorWidthIn: number | null;
  interiorHeightIn: number | null;
  maxPayloadLbs: number | null;
  gvwrLbs: number | null;
  palletSpaces: number | null;

  hasLiftgate: boolean;
  liftgateCapacityLbs: number | null;
  hasPalletJack: boolean;
  hasStrapsOrLoadBars: boolean;
  hasTarpsAndChains: boolean;
  securementTools: string;

  reeferTempMinF: number | null;
  reeferTempMaxF: number | null;
  hazmatCertified: boolean;

  /** e.g. "Sleeper tractor". */
  truckType: string;
  /** Trailer in the carrier's own words when the list does not fit (hotshot, conestoga, lowboy…). */
  trailerNote: string;
  /** Straps, chains, tarps, load bars… as told by the carrier. */
  equipmentList: string[];
  /** Has it on board? By name, e.g. "Pallet jack". No entry = nobody asked. */
  gear: Record<string, YesNoUnknown>;
  /** e.g. "2021 Freightliner Cascadia". */
  yearMake: string;
  trailerNumber: string;
  milesPerGallon: number | null;
  /** Other abilities or limits (TWIC, team drivers, no NYC…). */
  restrictions: string;
  availability: TruckAvailability | null;

  /** Outside size and weight of the whole truck + trailer, for truck routing. */
  roadHeightIn: number | null;
  roadWidthIn: number | null;
  roadLengthFt: number | null;
  roadGrossLbs: number | null;
  axleCount: number | null;

  baseLocation: string;
  maxRadiusOrLanes: string;
  returnHomeNote: string;

  /** Rate targets the Call Desk uses for this truck. */
  minTargetPerTotalMile: number | null;
  operatingCostPerMile: number | null;

  notes: string;
}

export type Truck = DbRecord & TruckFields;

export type TripStyle = 'unknown' | 'normal' | 'tri_haul' | 'either';

/** What this driver likes. Every part may be empty. */
export interface DriverPreferences {
  /** States or cities, e.g. "TX", "Atlanta, GA". */
  destinations: string[];
  avoid: string[];
  lanes: { from: string; to: string }[];
  tripStyle: TripStyle;
  /** Must be home by: the driver's own clock, "2027-01-08T18:00". */
  homeBy: string | null;
  maxDaysOut: number | null;
  minRatePerMile: number | null;
  maxEmptyMiles: number | null;
  maxTripMiles: number | null;
  /** Loads or unloads by hand (touch freight). */
  touchFreight: YesNoUnknown;
}

export type DriverStatus = 'available' | 'on_load' | 'off_duty';
export type CdlClass = 'A' | 'B' | 'C' | 'none' | 'unknown';

export interface DriverFields {
  name: string;
  phone: string;
  email: string;
  carrierId: string | null;
  assignedTruckId: string | null;
  status: DriverStatus;

  /** Only class, state and expiry. Never the licence number itself (sensitive ID). */
  cdlClass: CdlClass;
  cdlState: string;
  cdlExpiresOn: string | null;
  medicalCardExpiresOn: string | null;
  tankerEndorsement: boolean;
  hazmatEndorsement: boolean;

  homeBase: string;
  preferences: DriverPreferences;
  notes: string;
}

export type Driver = DbRecord & DriverFields;
