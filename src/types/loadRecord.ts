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
}

export type LoadRecord = DbRecord & LoadFields;
