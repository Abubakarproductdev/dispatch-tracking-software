import type { DbRecord } from '@/lib/db';
import type { CheckMark } from '@/types/loadRecord';

export type ProblemType =
  // At shipper / receiver
  | 'lumper'
  | 'detention'
  | 'layover'
  | 'driver_assist'
  | 'tonu'
  | 'facility_closed'
  | 'long_loading'
  | 'load_not_ready'
  // On the road
  | 'breakdown'
  | 'accident'
  | 'theft'
  | 'running_late'
  | 'missed_appointment'
  | 'reefer_temp'
  | 'overweight'
  | 'weight_differs'
  | 'hos'
  | 'driver_unreachable'
  | 'dangerous_weather'
  | 'road_closure'
  | 'trailer_mismatch'
  // Booking
  | 'driver_cancels'
  | 'broker_cancels'
  | 'broker_silent'
  | 'wrong_address'
  // Delivery
  | 'shortage'
  | 'damage'
  | 'receiver_refuses'
  | 'pod_problem'
  // Billing
  | 'short_paid'
  | 'other';

/** Critical = safety / cargo at risk; Action needed = do something now; Waiting = waiting on someone else. */
export type ProblemSeverity = 'critical' | 'action' | 'waiting';
export type ProblemStatus = 'open' | 'escalated_to_carrier' | 'pending_external' | 'closed';

export type MoneyKind = 'detention' | 'layover' | 'lumper' | 'tonu' | 'driver_assist';
/** Money only counts once the broker has confirmed it in writing. */
export type MoneyStatus = 'requested' | 'confirmed_in_writing' | 'denied';

export interface ProblemMoney {
  kind: MoneyKind;
  amount: number | null;
  status: MoneyStatus;
  /** Email / message / revised RC that confirms it. Required for "confirmed in writing". */
  writtenProof: string;
  confirmedBy: string;
  confirmedAt: string | null;
  /** Lumper only: receipt received from the driver. */
  receiptReceived: boolean;
}

export interface ProblemNote {
  id: string;
  at: string;
  by: string;
  text: string;
}

export interface ProblemFields {
  type: ProblemType;
  title: string;
  severity: ProblemSeverity;
  status: ProblemStatus;
  loadId: string | null;
  loadNumber: string;
  carrierId: string | null;
  carrierName: string;
  truckId: string | null;
  owner: string;
  /** When the next action is due (UTC). */
  dueAt: string | null;
  reportedBy: string;
  reportedAt: string;
  location: string;
  description: string;
  /** Ticked steps of the ready-made step list. */
  steps: Record<string, CheckMark>;
  notes: ProblemNote[];
  money: ProblemMoney | null;
  /** Shortage / count problems: what the BOL says vs. what arrived. */
  counts: { expected: number | null; actual: number | null; unit: string } | null;
  closeReason: string;
  closedAt: string | null;
  closedBy: string;
}

export type Problem = DbRecord & ProblemFields;
