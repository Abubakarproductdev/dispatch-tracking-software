import type { DbRecord } from '@/lib/db';
import type { CostSheet } from '@/types/cost';

export type YesNoUnknown = 'yes' | 'no' | 'unknown';

export type OperatingScope = 'interstate' | 'intrastate' | 'unknown';

/** Result of checking the carrier on the FMCSA website (done by a person, not the app). */
export type AuthorityResult = 'not_checked' | 'active' | 'inactive';

export type CarrierDocumentType =
  | 'mc_certificate'
  | 'coi'
  | 'w9'
  | 'voided_check'
  | 'noa'
  | 'dispatch_agreement'
  | 'boc3'
  | 'hazmat_permit'
  | 'liquor_permit'
  | 'dot_registration'
  | 'drivers_license';

/** "requested" = we asked the carrier for it and are waiting. */
export type DocumentStatus = 'missing' | 'requested' | 'received' | 'checked' | 'needs_replacement';

export interface CarrierDocument {
  status: DocumentStatus;
  /** Local date YYYY-MM-DD, or null when it does not expire / is not known. */
  expiresOn: string | null;
  note: string;
}

export type OperatingType = 'unknown' | 'owner_operator' | 'small_fleet' | 'company_driver' | 'other';
export type CommPreference = 'unknown' | 'call' | 'text' | 'whatsapp' | 'email';
/** Where we stand with this carrier. */
export type Relationship = 'unknown' | 'lead' | 'onboarding' | 'active' | 'inactive';

/** What the carrier told us on calls. Empty text = unknown. */
export interface CarrierProfile {
  operatingType: OperatingType;
  /** Runs under its own MC, or leased onto another company's authority. */
  authorityOwner: 'unknown' | 'own' | 'leased';
  leasedToCompany: string;
  /** e.g. "Less than 3 months". */
  authorityAge: string;
  truckCount: string;
  driverCount: string;
  statesServed: string;
  preferredLanes: string;
  haulLength: string[];
  avoid: string;
  findsLoads: string[];
  dispatchNeeds: string;
  commPreference: CommPreference;
  relationship: Relationship;
}

/** From the certificate of insurance (COI). Brokers ask for these. */
export interface CarrierInsurance {
  agentName: string;
  agentPhone: string;
  autoLiability: number | null;
  cargo: number | null;
}

/** What one mile costs this carrier, all costs together, fuel too. */
export interface CarrierCost {
  perMile: number;
  source: 'calculated' | 'typed';
  /** UTC time it was saved. */
  savedAt: string;
  /** Are tolls already in it? Then they must not be counted again for a load. */
  tollsIncluded: YesNoUnknown;
}

/** Everything typed into the carrier form. */
export interface CarrierFields {
  companyName: string;
  dbaName: string;
  ownerName: string;
  phone: string;
  email: string;
  address: string;
  afterHoursContact: string;

  dotNumber: string;
  mcNumber: string;
  operatingScope: OperatingScope;

  authorityResult: AuthorityResult;
  authorityCheckedBy: string;
  /** Local date YYYY-MM-DD. */
  authorityCheckedOn: string | null;
  authorityNote: string;

  usesFactoring: YesNoUnknown;
  factoringCompany: string;
  factoringContact: string;

  /** Turn on only if this carrier hauls that kind of freight. */
  haulsHazmat: boolean;
  haulsLiquor: boolean;

  profile: CarrierProfile;
  insurance: CarrierInsurance;
  /** null = not known yet. */
  costPerMile: CarrierCost | null;
  /** What was typed in the calculator of Step 1. */
  costSheet: CostSheet | null;

  documents: Record<CarrierDocumentType, CarrierDocument>;

  /** A person can block a carrier for any reason (e.g. unpaid dispatch fee, safety concern). */
  manuallyBlocked: boolean;
  blockReason: string;

  notes: string;
}

export type Carrier = DbRecord & CarrierFields;
