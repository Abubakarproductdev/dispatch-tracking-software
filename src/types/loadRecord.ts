import type { DbRecord } from '@/lib/db';
import type { LoadDraft } from '@/types/load';

/** The 12 normal stages of a load, plus the ways a load can stop early or get stuck. */
export type LoadStage =
  | 'found'
  | 'waiting_carrier_ok'
  | 'broker_setup'
  | 'rc_check'
  | 'booked'
  | 'driver_sheet_sent'
  | 'going_to_pickup'
  | 'loaded'
  | 'in_transit'
  | 'delivered'
  | 'invoiced'
  | 'paid'
  | 'cancelled'
  | 'carrier_rejected'
  | 'tonu'
  | 'problem';

/** Everything typed on the Call Desk, kept exactly as typed so nothing has to be typed twice. */
export type CallDetails = Omit<LoadDraft, 'id' | 'createdAt' | 'updatedAt' | 'selectedCarrierFilter'>;

/** A ticked checklist item: who ticked it and when (UTC). */
export interface CheckMark {
  by: string;
  at: string;
}

/** A call or note written on the load page. */
export interface TimelineNote {
  id: string;
  at: string;
  by: string;
  kind: 'call' | 'note';
  text: string;
}

/** The terms the carrier decides on. If any of these change, the carrier must approve again. */
export interface MaterialTerms {
  carrierId: string | null;
  truckId: string | null;
  brokerBaseRate: number | null;
  isAllIn: string;
  linehaul: number | null;
  fuelSurcharge: number | null;
  confirmedAdditionalCarrierPay: number | null;
  stops: { type: string; place: string; date: string; startTime: string; endTime: string; timeZone: string }[];
  totalWeightLbs: number | null;
  commodity: string;
  equipment: string;
  hazmat: string;
  reeferTempMinF: number | null;
  reeferTempMaxF: number | null;
}

export type CarrierDecision = 'approved' | 'rejected' | 'needs_clarification';

export interface CarrierApproval {
  decision: CarrierDecision;
  /** Who at the carrier answered, e.g. "Mike (owner)". */
  carrierPerson: string;
  method: 'phone' | 'text' | 'email' | 'in_person';
  approvedRate: number | null;
  conditions: string;
  /** Dispatcher who recorded it, and when (UTC). */
  recordedBy: string;
  at: string;
  terms: MaterialTerms;
}

export type RcItem =
  | 'rate'
  | 'pickup'
  | 'delivery'
  | 'weight'
  | 'equipment'
  | 'commodity'
  | 'references'
  | 'extra_terms'
  | 'carrier_name';

export interface RcCheck {
  /** Local date the RC was received (YYYY-MM-DD). */
  receivedOn: string | null;
  items: Partial<Record<RcItem, 'matches' | 'wrong'>>;
  note: string;
  checkedBy: string;
  checkedAt: string | null;
  /** When the dispatcher asked the broker to fix it (UTC). */
  correctionRequestedAt: string | null;
  /** The terms the RC was checked against. */
  terms: MaterialTerms | null;
}

/** One version of the driver dispatch sheet that was sent to the driver. */
export interface SheetVersion {
  version: number;
  /** A fingerprint of everything on the sheet, to notice when the load changes. */
  fingerprint: string;
  sentAt: string;
  sentBy: string;
  method: 'text' | 'email' | 'app' | 'printed';
}

export interface DriverSheetLog {
  versions: SheetVersion[];
  acknowledgedVersion: number | null;
  acknowledgedAt: string | null;
  acknowledgedBy: string;
}

export interface LoadFields {
  stage: LoadStage;
  /** The broker's own load / reference number. */
  brokerLoadNumber: string;
  brokerId: string | null;
  brokerName: string;
  carrierId: string | null;
  carrierName: string;
  truckId: string | null;
  truckLabel: string;
  driverId: string | null;
  dispatcherName: string;
  /** The Call Desk draft this load came from. Saving the same call again updates this load. */
  callDeskDraftId: string;
  call: CallDetails;
  /** Ticked checklist items, by item id. */
  checks: Record<string, CheckMark>;
  /** Calls and notes added on the load page (newest last). */
  timeline: TimelineNote[];
  /** Where the load was before it was cancelled / put on a problem, so it can go back. */
  stageBeforeException: LoadStage | null;
  carrierApproval: CarrierApproval | null;
  rcCheck: RcCheck | null;
  driverSheet: DriverSheetLog | null;
}

export type LoadRecord = DbRecord & LoadFields;
