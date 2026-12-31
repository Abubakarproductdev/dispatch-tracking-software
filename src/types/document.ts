import type { DbRecord } from '@/lib/db';
import type { DocumentStatus } from '@/types/carrier';

export type DocOwnerType = 'carrier' | 'driver' | 'truck' | 'broker' | 'load';

export type DocType =
  // Carrier
  | 'mc_certificate'
  | 'coi'
  | 'w9'
  | 'voided_check'
  | 'noa'
  | 'hazmat_permit'
  | 'liquor_permit'
  | 'permit'
  | 'dispatch_agreement'
  | 'boc3'
  | 'dot_registration'
  // Driver or carrier: only when a broker or insurer really asks for it
  | 'drivers_license'
  | 'medical_card'
  // Truck
  | 'registration'
  | 'inspection'
  // Broker
  | 'carrier_packet'
  // Load
  | 'rate_confirmation'
  | 'rate_confirmation_signed'
  | 'driver_sheet'
  | 'bol'
  | 'pod'
  | 'lumper_receipt'
  | 'scale_ticket'
  | 'detention_evidence'
  | 'layover_tonu_evidence'
  | 'temperature_record'
  | 'invoice'
  // Any
  | 'photo'
  | 'other';

/** One uploaded file. The file itself is kept in the private .data/files folder on the server. */
export interface DocumentFields {
  ownerType: DocOwnerType;
  ownerId: string;
  /** Same as ownerId when ownerType is "load" (kept so loads can find their files quickly). */
  loadId: string | null;
  type: DocType;
  status: DocumentStatus;
  fileName: string;
  storedAs: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string;
  uploadedAt: string;
  expiresOn: string | null;
  note: string;
}

export type DocumentRecord = DbRecord & DocumentFields;
