import type { DbRecord } from '@/lib/db';
import type { EquipmentType } from '@/types/load';

export type TruckStatus = 'available' | 'on_load' | 'out_of_service';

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

  baseLocation: string;
  maxRadiusOrLanes: string;
  returnHomeNote: string;

  /** Rate targets the Call Desk uses for this truck. */
  minTargetPerTotalMile: number | null;
  operatingCostPerMile: number | null;

  notes: string;
}

export type Truck = DbRecord & TruckFields;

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
  notes: string;
}

export type Driver = DbRecord & DriverFields;
