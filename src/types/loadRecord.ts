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
}

export type LoadRecord = DbRecord & LoadFields;
