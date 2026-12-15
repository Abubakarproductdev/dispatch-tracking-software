import type { CallFields, CallKind, CallOutcome, CallRecord } from '@/types/call';

export const CALL_KIND_LABELS: Record<CallKind, string> = {
  cold_call: 'Cold call',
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
  cold_call: ['interested', 'call_back_later', 'not_interested', 'not_qualified', 'no_answer'],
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
  const savesCarrier = call.outcome === 'onboarding_started' || (call.kind === 'cold_call' && call.outcome === 'interested');
  if (savesCarrier && !String(call.data.companyName ?? '').trim()) {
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

const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '').slice(-10);
/** The same U.S. number, however it was typed. */
export const samePhone = (a: unknown, b: unknown): boolean => digits(a).length === 10 && digits(a) === digits(b);

/** What to know before dialing: they asked us to stop, or (cold calls) this number was called before. */
export function phoneWarning(calls: CallRecord[], phone: string, call: Pick<CallRecord, 'id' | 'kind' | 'followUpOf'>): string | undefined {
  const before = calls.filter((c) => c.id !== call.id && c.status === 'done' && samePhone(c.data?.phone, phone)).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  if (before.some((c) => c.data.doNotCall === 'yes')) return 'This person asked not to be called again.';
  const last = before[0];
  if (call.kind !== 'cold_call' || call.followUpOf || !last) return undefined;
  return `You called this number on ${new Date(last.startedAt).toLocaleDateString([], { dateStyle: 'medium' })}${last.outcome ? `: ${OUTCOME_LABELS[last.outcome]}` : ''}.`;
}
