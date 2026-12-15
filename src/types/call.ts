import type { DbRecord } from '@/lib/db';
import type { LoadDraft } from '@/types/load';

export type CallKind = 'cold_call' | 'new_carrier' | 'old_carrier' | 'broker';

/** Everything answered on the call, by field key. Lists are used for "pick all that apply". */
export type CallValue = string | string[];
export type CallData = Record<string, CallValue>;

/** One answered question, in the order it was asked. */
export interface CallStep {
  nodeId: string;
  /** The answer button that was pressed, "other" for an unexpected answer, or null when only fields were filled. */
  answerId: string | null;
  /** The other person's own words (for unexpected answers). */
  text: string;
  at: string;
}

export type CallOutcome =
  // New carrier
  | 'interested'
  | 'onboarding_started'
  | 'not_interested'
  | 'follow_up'
  | 'call_back_later'
  | 'not_qualified'
  // Old carrier
  | 'available'
  | 'not_available'
  | 'issue_reported'
  // Broker
  | 'load_accepted'
  | 'waiting_carrier_ok'
  | 'negotiating'
  | 'rate_not_agreed'
  | 'load_covered'
  | 'carrier_not_accepted'
  // Any
  | 'no_answer';

export interface CallFields {
  kind: CallKind;
  status: 'in_progress' | 'done';
  /** Readable name for lists and the change log, e.g. "New carrier: ABC Trucking". */
  title: string;
  carrierId: string | null;
  truckId: string | null;
  brokerId: string | null;
  loadId: string | null;
  /** Broker calls: the Call Desk draft this call is about, and a copy of what was typed. */
  draftId: string | null;
  draft: LoadDraft | null;
  dispatcher: string;
  data: CallData;
  path: CallStep[];
  currentNode: string | null;
  outcome: CallOutcome | null;
  /** When to call again (UTC). */
  followUpAt: string | null;
  /** The earlier call this one follows up on. */
  followUpOf: string | null;
  /** The follow-up was done (another call was made or it was ticked off). */
  followUpDone: boolean;
  notes: string;
  startedAt: string;
  endedAt: string | null;
}

export type CallRecord = DbRecord & CallFields;
