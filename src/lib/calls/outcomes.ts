import type { CallFields, CallKind, CallOutcome, CallRecord } from '@/types/call';

export const CALL_KIND_LABELS: Record<CallKind, string> = {
  new_carrier: 'New carrier',
  old_carrier: 'Carrier check-in',
  broker: 'Broker',
};

export const OUTCOME_LABELS: Record<CallOutcome, string> = {
  interested: 'Interested',
  onboarding_started: 'Onboarding started',
  not_interested: 'Not interested',
  follow_up: 'Follow up required',
  call_back_later: 'Call back later',
  not_qualified: 'Not qualified',
  available: 'Available: look for a load',
  not_available: 'Not available',
  issue_reported: 'Problem reported',
  load_accepted: 'Accepted: save the load',
  waiting_carrier_ok: 'Waiting for the carrier’s OK',
  negotiating: 'Still negotiating',
  rate_not_agreed: 'Rate not agreed',
  load_covered: 'Load already covered',
  carrier_not_accepted: 'Broker cannot use this carrier',
  no_answer: 'No answer',
};

export const OUTCOMES: Record<CallKind, CallOutcome[]> = {
  new_carrier: ['interested', 'onboarding_started', 'not_interested', 'follow_up', 'call_back_later', 'not_qualified', 'no_answer'],
  old_carrier: ['available', 'not_available', 'issue_reported', 'follow_up', 'call_back_later', 'no_answer'],
  broker: ['load_accepted', 'waiting_carrier_ok', 'negotiating', 'call_back_later', 'rate_not_agreed', 'load_covered', 'carrier_not_accepted', 'no_answer'],
};

/** These results only make sense with a date to call again. */
export const NEEDS_FOLLOW_UP: CallOutcome[] = ['follow_up', 'call_back_later', 'negotiating'];

/** What the dispatcher has to fix before the call can be saved. */
export function finishProblems(call: Pick<CallFields, 'kind' | 'data' | 'outcome' | 'followUpAt'>): string[] {
  const out: string[] = [];
  if (!call.outcome) return ['Choose the result of the call.'];
  if (!OUTCOMES[call.kind].includes(call.outcome)) out.push('This result does not fit this kind of call.');
  if (NEEDS_FOLLOW_UP.includes(call.outcome) && !call.followUpAt) out.push('Pick the date and time to call again.');
  if (call.outcome === 'onboarding_started' && !String(call.data.companyName ?? '').trim()) {
    out.push('Enter the company name. The carrier is saved under that name.');
  }
  return out;
}

/** Calls to make again, earliest first. */
export function openFollowUps(calls: CallRecord[]): CallRecord[] {
  return calls
    .filter((c) => c.status === 'done' && c.followUpAt && !c.followUpDone)
    .sort((a, b) => (a.followUpAt ?? '').localeCompare(b.followUpAt ?? ''));
}

/** An earlier call with the same phone number (so nobody is called twice, or after asking us to stop). */
export function earlierCall(calls: CallRecord[], phone: string, exceptId: string): CallRecord | null {
  const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '').slice(-10);
  const wanted = digits(phone);
  if (wanted.length < 10) return null;
  return calls.filter((c) => c.id !== exceptId && c.status === 'done' && digits(c.data?.phone) === wanted).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] ?? null;
}
