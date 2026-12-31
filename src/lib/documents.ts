/**
 * Document types, labels and status rules. No file or network access here.
 */
import type { DocumentStatus } from '@/types/carrier';
import type { DocOwnerType, DocType, DocumentFields } from '@/types/document';

export const DOC_TYPE_LABELS: Record<DocType, string> = {
  mc_certificate: 'MC letter',
  coi: 'Certificate of insurance (COI)',
  w9: 'W-9',
  voided_check: 'Voided check',
  noa: 'Notice of assignment (NOA)',
  hazmat_permit: 'Hazmat permit',
  liquor_permit: 'Liquor permit',
  permit: 'Permit',
  dispatch_agreement: 'Carrier–dispatch agreement',
  boc3: 'BOC-3 (process agent filing)',
  dot_registration: 'DOT letter',
  drivers_license: 'Driver’s license (only if really needed)',
  medical_card: 'Medical card',
  registration: 'Registration / cab card',
  inspection: 'Annual inspection',
  carrier_packet: 'Carrier packet',
  rate_confirmation: 'Rate confirmation (RC)',
  rate_confirmation_signed: 'Rate confirmation, signed copy',
  driver_sheet: 'Driver dispatch sheet',
  bol: 'Bill of lading (BOL)',
  pod: 'Proof of delivery (POD)',
  lumper_receipt: 'Lumper receipt',
  scale_ticket: 'Scale ticket',
  detention_evidence: 'Detention evidence (in/out times)',
  layover_tonu_evidence: 'Layover / TONU evidence',
  temperature_record: 'Temperature record (reefer download)',
  invoice: 'Invoice',
  photo: 'Photo / evidence',
  other: 'Other',
};

/** Which types make sense for each owner (shown in the upload list). */
export const DOC_TYPES_FOR: Record<DocOwnerType, DocType[]> = {
  carrier: ['mc_certificate', 'coi', 'w9', 'voided_check', 'noa', 'hazmat_permit', 'liquor_permit', 'dispatch_agreement', 'boc3', 'dot_registration', 'drivers_license', 'permit', 'other'],
  broker: ['carrier_packet', 'other'],
  driver: ['drivers_license', 'medical_card', 'permit', 'other'],
  truck: ['registration', 'inspection', 'permit', 'photo', 'other'],
  load: ['rate_confirmation', 'carrier_packet', 'rate_confirmation_signed', 'driver_sheet', 'bol', 'pod', 'lumper_receipt', 'scale_ticket', 'detention_evidence', 'layover_tonu_evidence', 'temperature_record', 'invoice', 'photo', 'other'],
};

export const DOC_STATUS_LABELS: Record<DocumentStatus, string> = {
  missing: 'Missing',
  requested: 'Requested',
  received: 'Received',
  checked: 'Checked',
  needs_replacement: 'Needs replacement',
};

/** Files the server accepts. HTML / SVG / scripts are never accepted. */
export const ALLOWED_FILE_TYPES: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/gif': '.gif',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
};
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export type DocState = DocumentStatus;

/**
 * The best status of a document type among the uploaded files:
 * checked > received > needs replacement > missing (nothing uploaded).
 */
export function docState(docs: Pick<DocumentFields, 'type' | 'status'>[], type: DocType): DocState {
  const of = docs.filter((d) => d.type === type).map((d) => d.status);
  if (of.includes('checked')) return 'checked';
  if (of.includes('received')) return 'received';
  if (of.includes('needs_replacement')) return 'needs_replacement';
  return 'missing';
}

/** A usable copy is on file (received or checked). */
export const isUsable = (s: DocState) => s === 'received' || s === 'checked';

export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
