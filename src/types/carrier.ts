import type { DbRecord } from '@/lib/db';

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
  | 'liquor_permit';

export type DocumentStatus = 'missing' | 'received' | 'checked' | 'needs_replacement';

export interface CarrierDocument {
  status: DocumentStatus;
  /** Local date YYYY-MM-DD, or null when it does not expire / is not known. */
  expiresOn: string | null;
  note: string;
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

  documents: Record<CarrierDocumentType, CarrierDocument>;

  /** A person can block a carrier for any reason (e.g. unpaid dispatch fee, safety concern). */
  manuallyBlocked: boolean;
  blockReason: string;

  notes: string;
}

export type Carrier = DbRecord & CarrierFields;
