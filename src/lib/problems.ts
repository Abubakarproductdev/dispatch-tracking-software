/**
 * The problem (exception) library: each problem type with its ready-made steps and a sample
 * message to the broker, taken from the dispatcher notes. No file or network access here.
 */
import type { MoneyKind, Problem, ProblemFields, ProblemSeverity, ProblemStatus, ProblemType } from '@/types/problem';

export interface ProblemTemplate {
  type: ProblemType;
  group: 'At shipper / receiver' | 'On the road' | 'Booking' | 'Delivery' | 'Billing' | 'Other';
  label: string;
  severity: ProblemSeverity;
  /** Safety first: shown in red at the top. */
  safety?: string;
  steps: string[];
  /** Sample message to the broker. {load} is replaced by the load number. */
  brokerMessage: string;
  money?: MoneyKind;
  /** Ask for "expected vs actual" counts (shortage). */
  counts?: boolean;
  /** While open, the load cannot move to the next stage. */
  blocksLoad?: boolean;
}

const notify = 'Tell the carrier (owner) right away';
const writtenOk = 'Get the broker’s approval IN WRITING (email / message / revised RC) and paste it below';

export const PROBLEM_TEMPLATES: ProblemTemplate[] = [
  {
    type: 'dangerous_weather',
    group: 'On the road',
    label: 'Dangerous weather on the route',
    severity: 'critical',
    safety: 'The driver decides when it is unsafe. Never push a driver to keep going in snow, ice, high wind or low visibility.',
    steps: [
      'Tell the driver to stop in a safe, legal place (truck stop, rest area) if conditions are dangerous',
      'Check the state 511 / DOT site for chain laws and closures (weather data does not show road closures)',
      'Tell the broker right away, with a new ETA',
      'Write down where the truck stopped and when it can safely move',
    ],
    brokerMessage: 'Hi, about load {load}: the driver has stopped safely near ___ because of ___ (snow / ice / wind). We will move as soon as it is safe and legal. New ETA: ___. I will update you at ___.',
    blocksLoad: false,
  },
  {
    type: 'road_closure',
    group: 'On the road',
    label: 'Road closed (driver reports it)',
    severity: 'action',
    steps: [
      'Ask the driver exactly where and which road is closed, and if police gave a detour',
      'Check the state 511 / DOT site for the closure and truck-legal detours',
      'Plan a truck-legal detour with the driver: low bridges, weight limits and no-truck roads',
      'Check the driver still has legal hours for the longer route',
      'Tell the broker the new ETA',
    ],
    brokerMessage: 'Hi, about load {load}: the driver reports ___ is closed near ___. We are taking a detour; new ETA is ___. Will update at ___.',
  },
  {
    type: 'load_not_ready',
    group: 'At shipper / receiver',
    label: 'Load not ready at pickup',
    severity: 'action',
    steps: [
      'Driver writes down the check-in time and asks the shipper when it will be ready',
      'Tell the broker at once, with the shipper’s answer',
      'Start the detention clock: free time counts from the appointment time',
      'If it will not be ready today, ask about layover or TONU in writing',
    ],
    brokerMessage: 'Hi, about load {load}: the driver checked in at ___ for the ___ appointment, and the shipper says the load is not ready until ___. Please confirm detention after free time, and layover if it rolls to tomorrow, in writing.',
    money: 'detention',
  },
  {
    type: 'trailer_mismatch',
    group: 'Booking',
    label: 'Trailer does not match the load',
    severity: 'critical',
    steps: [
      'Stop: do not load freight the trailer cannot carry legally or safely',
      'Find out exactly what does not match: type, length, temperature, equipment (straps, load bars, tarps)',
      'Tell the broker right away and ask if the load can still go, in writing',
      'If not, find a matching truck or cancel the load with the broker in writing',
    ],
    brokerMessage: 'Hi, about load {load}: our trailer is ___ but the load needs ___. Can it still go as is? Please confirm in writing, or we will need to release the load.',
    blocksLoad: true,
  },
  // ---------------- At shipper / receiver ----------------
  {
    type: 'lumper',
    group: 'At shipper / receiver',
    label: 'Lumper fee',
    severity: 'action',
    steps: [
      'Ask the driver: facility name, lumper amount, who wants to be paid and how',
      'Call the broker BEFORE the driver pays and ask who pays (broker pays directly, Comcheck, or carrier pays and is reimbursed)',
      writtenOk,
      'Driver gets a lumper receipt and sends a photo',
      'Lumper reimbursement goes on its own invoice line (not part of the rate)',
    ],
    brokerMessage:
      'Hi, about load {load}: the facility says lumpers are required to load/unload, amount $___. This was not on the rate confirmation. Can you send a Comcheck or confirm in writing that you will reimburse it in full? The driver will send the receipt.',
    money: 'lumper',
  },
  {
    type: 'detention',
    group: 'At shipper / receiver',
    label: 'Detention (waiting past free time)',
    severity: 'action',
    steps: [
      'Check in/out times are recorded in Tracking (arrival / departure)',
      'Tell the broker as soon as the free time is close to running out, not afterwards',
      'Ask the driver to get in/out times written on the BOL',
      writtenOk,
      'Ask for a revised RC with the detention amount',
    ],
    brokerMessage:
      'Hi, about load {load}: our driver checked in at ___ (on time for the ___ appointment) and is still waiting to be loaded. Free time ends at ___. Please confirm detention at $___/hour after free time, in writing, and send a revised rate confirmation.',
    money: 'detention',
  },
  {
    type: 'layover',
    group: 'At shipper / receiver',
    label: 'Layover (wait to the next day)',
    severity: 'action',
    steps: [
      'Record the time the facility said it cannot load/unload today, and who said it',
      notify,
      'Tell the broker and ask for the layover amount',
      writtenOk,
      'Check the driver has a safe place to park and the new appointment time',
      'If the stop time changes: update the load (Call Desk → Save to Loads), get the carrier’s OK again and send the new driver sheet',
    ],
    brokerMessage:
      'Hi, about load {load}: the driver arrived on time at ___, but the facility says it cannot load until tomorrow at ___. Please confirm a layover payment of $___ in writing and the new appointment time.',
    money: 'layover',
  },
  {
    type: 'driver_assist',
    group: 'At shipper / receiver',
    label: 'Driver assist (driver loads / unloads)',
    severity: 'action',
    steps: [
      'Ask the carrier if the driver agrees to load / unload',
      'Ask the broker for driver-assist pay',
      writtenOk,
    ],
    brokerMessage:
      'Hi, about load {load}: the facility wants our driver to load/unload, which was not on the rate confirmation. Our driver-assist charge is $___. Please confirm in writing and send a revised RC.',
    money: 'driver_assist',
  },
  {
    type: 'tonu',
    group: 'At shipper / receiver',
    label: 'TONU (truck ordered, not used)',
    severity: 'action',
    steps: [
      'Record when the driver arrived / was dispatched and who cancelled',
      notify,
      'Ask the broker for TONU (not guaranteed: depends on the RC and who cancelled)',
      writtenOk,
      'Change the load’s stage to “TONU” (Change stage card on the Load page)',
    ],
    brokerMessage:
      'Hi, about load {load}: our truck was dispatched / arrived at ___ and the load was cancelled at ___. Please confirm a TONU payment of $___ in writing.',
    money: 'tonu',
  },
  {
    type: 'facility_closed',
    group: 'At shipper / receiver',
    label: 'Facility closed / nobody there',
    severity: 'action',
    steps: [
      'Record the arrival time in Tracking and ask the driver for photos of the closed gate / sign',
      'Write down every call to the facility (time, number, answer) in the notes below',
      'Call the broker and wait for written instructions (set this problem to “Waiting on someone else”)',
      'Ask about layover / TONU if the load cannot be done today',
    ],
    brokerMessage:
      'Hi, about load {load}: our driver arrived at ___ at ___ and the facility is closed / nobody answers. We called ___ times. Please advise in writing how to proceed. If the load cannot be picked up today, we will need layover or TONU.',
    blocksLoad: true,
  },
  {
    type: 'long_loading',
    group: 'At shipper / receiver',
    label: 'Load not ready / long loading',
    severity: 'waiting',
    steps: [
      'Record check-in time in Tracking',
      'Tell the broker before the free time ends',
      'If it goes past free time: open a Detention problem too',
    ],
    brokerMessage: 'Hi, about load {load}: our driver checked in at ___ and the load is not ready yet. Free time ends at ___. Please keep us updated; detention applies after that.',
  },

  // ---------------- On the road ----------------
  {
    type: 'breakdown',
    group: 'On the road',
    label: 'Breakdown (tire, engine, transmission, reefer)',
    severity: 'action',
    safety: 'Driver safety first: the truck must be stopped in a safe place, hazard lights / triangles out.',
    steps: [
      'Ask the driver for the exact location and what broke',
      'Ask if the cargo is safe (and reefer temperature if a reefer)',
      notify,
      'Mark the truck “Out of service” on the Drivers & Trucks page',
      'Call the broker, explain, and give an estimated delay',
      'Carrier arranges roadside help or towing',
      'Keep the broker updated until fixed (Tracking → Check call)',
      'Never promise the broker the carrier will pay every cost before asking the carrier',
    ],
    brokerMessage:
      'Hi, I’m calling about load {load}. Our driver has a mechanical problem about ___ miles from ___. The cargo is safe. We are arranging roadside help and I will send a new ETA as soon as I have it.',
    blocksLoad: true,
  },
  {
    type: 'accident',
    group: 'On the road',
    label: 'Accident',
    severity: 'critical',
    safety: 'Safety first: if anyone is hurt or in danger, the driver calls 911. Do not investigate or decide who is at fault.',
    steps: [
      'Make sure the driver is safe; 911 if needed',
      notify,
      'Tell the broker (only verified facts)',
      'Carrier contacts its insurance',
      'Keep photos, police report number and messages (attach in Documents)',
    ],
    brokerMessage: 'Hi, about load {load}: our driver was involved in an accident near ___. The driver is ___. The carrier is handling it with its insurance and we will send verified updates.',
    blocksLoad: true,
  },
  {
    type: 'theft',
    group: 'On the road',
    label: 'Theft / robbery',
    severity: 'critical',
    safety: 'Driver safety first: if in danger, call 911. Never tell the driver to chase thieves or risk themselves for the cargo.',
    steps: [
      'Make sure the driver is safe; 911 if there is danger',
      'Report the theft to the police and write down the report number',
      notify,
      'Tell the broker',
      'Carrier contacts its insurance',
      'Keep the police report, photos, GPS data and messages (attach in Documents)',
    ],
    brokerMessage:
      'Unfortunately, our driver has reported a cargo theft on load {load}. The police have been notified (report #___) and we are working with the carrier’s insurance. We will send the police report and updates as soon as we have them.',
    blocksLoad: true,
  },
  {
    type: 'running_late',
    group: 'On the road',
    label: 'Running late',
    severity: 'action',
    steps: [
      'Ask the driver: why, where now, and new ETA',
      'Tell the broker BEFORE the appointment is missed',
      'Ask for the appointment to be moved and get the new time in writing',
      'Record the new ETA in Tracking',
    ],
    brokerMessage: 'Hi, about load {load}: our driver is running late because ___. Current location ___, new ETA ___. Can you move the appointment and confirm the new time in writing?',
  },
  {
    type: 'missed_appointment',
    group: 'On the road',
    label: 'Missed appointment',
    severity: 'action',
    steps: ['Write down why it was missed', 'Tell the broker and ask for a new appointment', 'Get the new appointment in writing', notify],
    brokerMessage: 'Hi, about load {load}: we missed the ___ appointment because ___. Please request a new appointment; the driver can be there by ___.',
  },
  {
    type: 'reefer_temp',
    group: 'On the road',
    label: 'Reefer temperature problem',
    severity: 'critical',
    steps: [
      'Ask the driver: set point, actual reading, alarm time, location',
      notify,
      'Tell the broker immediately and follow the shipment’s instructions',
      'Keep the reefer temperature download / logs (attach in Documents)',
    ],
    brokerMessage: 'Hi, about load {load}: the reefer shows ___ °F (set point ___ °F) since ___. The carrier is working on it. Please advise how the shipper wants us to proceed.',
    blocksLoad: true,
  },
  {
    type: 'overweight',
    group: 'On the road',
    label: 'Overweight',
    severity: 'critical',
    steps: ['Do NOT continue until the carrier fixes it legally', 'Get the scale ticket', notify, 'Tell the broker and ask for the load to be reworked'],
    brokerMessage: 'Hi, about load {load}: the truck scaled at ___ lbs, over the legal limit. We cannot move it like this. Please have the shipper rework the load.',
    blocksLoad: true,
  },
  {
    type: 'weight_differs',
    group: 'On the road',
    label: 'Weight / count differs from the booking',
    severity: 'action',
    steps: [
      'Do not continue on a guess: driver waits at the shipper if safe',
      'Write the real numbers on the BOL and get a photo',
      notify,
      'Ask the broker for corrected load details (and a revised RC if the terms change)',
      'Carrier/driver decides if the truck can legally and safely take it',
    ],
    brokerMessage: 'Hi, about load {load}: the BOL shows ___ (pieces/pallets/lbs) but the load was booked as ___. Please confirm the correct details in writing before the driver leaves.',
    counts: true,
    blocksLoad: true,
  },
  {
    type: 'hos',
    group: 'On the road',
    label: 'Driver out of hours (HOS)',
    severity: 'action',
    safety: 'Never push the driver to drive past legal hours. The ELD is the official record, not this app.',
    steps: ['Ask the carrier for the driver’s confirmed available hours', 'Carrier confirms a safe, legal plan', 'Tell the broker the likely delay', 'Update the ETA only after the carrier confirms'],
    brokerMessage: 'Hi, about load {load}: our driver needs a legal rest break. New ETA is ___. We will confirm as soon as the driver is back on the road.',
    blocksLoad: true,
  },
  {
    type: 'driver_unreachable',
    group: 'On the road',
    label: 'Driver unreachable / tracking down',
    severity: 'action',
    steps: ['Call and text the driver; write each try in the notes', 'Call the carrier contact', 'Do not guess the location: record updates by source in Tracking', 'Tell the broker if a check call is missed'],
    brokerMessage: 'Hi, about load {load}: the tracking is down at the moment. We are getting manual updates from the driver and will send the next one by ___.',
  },

  // ---------------- Booking ----------------
  {
    type: 'driver_cancels',
    group: 'Booking',
    label: 'Driver cancels before pickup',
    severity: 'action',
    steps: [
      'Confirm the problem with the driver',
      notify,
      'Call the broker immediately and explain',
      'Apologise and ask to cancel WITHOUT a TONU charge',
      'If the carrier has another suitable truck, ask the broker if a substitute truck is OK',
      'Change the load’s stage (Cancelled) or assign the new truck',
    ],
    brokerMessage:
      'Hi, unfortunately our driver reported a mechanical issue during the pre-trip inspection on load {load}, and the truck can’t make the scheduled pickup. We’re sorry for the trouble. Could you cancel the load without a TONU charge? If it helps, we may have another truck available.',
  },
  {
    type: 'broker_cancels',
    group: 'Booking',
    label: 'Broker cancels',
    severity: 'action',
    steps: ['Write down who cancelled and when', notify, 'If the truck was already dispatched or there: ask for TONU (open a TONU problem)', 'Change the load’s stage to Cancelled or TONU'],
    brokerMessage: 'Hi, about load {load}: we got your cancellation at ___. Our truck was already ___. Please confirm the TONU amount in writing.',
  },
  {
    type: 'broker_silent',
    group: 'Booking',
    label: 'Broker stops responding',
    severity: 'waiting',
    steps: ['Write each call / email in the notes', 'Escalate to the broker’s operations team / after-hours line', 'Do not let the driver move without instructions'],
    brokerMessage: 'Hi, we have been trying to reach you about load {load} since ___. Please call ___ as soon as possible.',
  },
  {
    type: 'wrong_address',
    group: 'Booking',
    label: 'Wrong address / broker changes a stop',
    severity: 'action',
    steps: [
      'Stop the driver before loading / unloading',
      'Get the correct address from the broker in writing',
      'Update the load (Call Desk → Save to Loads)',
      'Get the carrier’s OK again and a revised RC',
      'Send the new driver sheet and get the driver to confirm it',
    ],
    brokerMessage: 'Hi, about load {load}: the address ___ does not match the facility. Please send the correct address in writing and a revised rate confirmation.',
    blocksLoad: true,
  },

  // ---------------- Delivery ----------------
  {
    type: 'shortage',
    group: 'Delivery',
    label: 'Shortage (missing pieces)',
    severity: 'action',
    steps: [
      'Driver does not leave until the shortage is written down (if safe and allowed)',
      'Receiver writes the count received on the POD',
      'Driver does NOT sign a clean POD: the shortage is written on it before signing',
      'Compare the BOL count with the received count (below)',
      'Get photos and the written notes',
      'Tell the broker and the carrier',
      'Follow the carrier’s instructions for the cargo claim',
    ],
    brokerMessage: 'Hi, about load {load}: the receiver counted ___ but the BOL says ___ (___ missing). The shortage is written on the POD and we have photos. Please advise.',
    counts: true,
  },
  {
    type: 'damage',
    group: 'Delivery',
    label: 'Damage',
    severity: 'action',
    steps: ['Photos of the damage', 'Receiver writes the damage on the POD; do not sign it clean', 'Tell the carrier and the broker', 'Keep the BOL / POD as they are (never change documents)'],
    brokerMessage: 'Hi, about load {load}: the receiver found damage to ___. It is noted on the POD and we have photos. Please advise.',
  },
  {
    type: 'receiver_refuses',
    group: 'Delivery',
    label: 'Receiver refuses delivery',
    severity: 'critical',
    steps: [
      'Record the arrival time and the exact reason for refusal',
      'Driver does not leave, dump or return the freight without written instructions',
      'Call the broker immediately',
      notify,
      'Get written instructions (redeliver / return / storage) and ask for layover or extra pay',
    ],
    brokerMessage: 'Hi, about load {load}: the receiver refused the delivery at ___ because ___. The driver is waiting on site. Please send written instructions.',
    blocksLoad: true,
  },
  {
    type: 'pod_problem',
    group: 'Delivery',
    label: 'POD missing or unreadable',
    severity: 'waiting',
    steps: ['Ask the driver for a clear photo/scan of the signed POD', 'If the driver no longer has it: ask the receiver / broker for a copy', 'Set the POD document to “Needs replacement” until a good copy arrives'],
    brokerMessage: 'Hi, about load {load}: could you send us a copy of the signed POD? The one we have is not readable.',
  },

  // ---------------- Billing ----------------
  {
    type: 'short_paid',
    group: 'Billing',
    label: 'Short paid',
    severity: 'action',
    steps: ['Write the expected and paid amounts (the invoice does this)', 'Ask the payer for the deduction details', 'Attach proof (RC, approvals, receipts)', 'Follow up until settled'],
    brokerMessage: 'Hi, about load {load}: we received $___ but the invoice was $___. Please send the reason for the $___ difference or pay the balance.',
  },
  {
    type: 'other',
    group: 'Other',
    label: 'Other problem',
    severity: 'action',
    steps: ['Write what happened in plain words', notify, 'Tell the broker if it affects the load'],
    brokerMessage: 'Hi, about load {load}: ___',
  },
];

export const PROBLEM_GROUPS = ['At shipper / receiver', 'On the road', 'Booking', 'Delivery', 'Billing', 'Other'] as const;

export function problemTemplate(type: ProblemType): ProblemTemplate {
  return PROBLEM_TEMPLATES.find((t) => t.type === type) ?? PROBLEM_TEMPLATES[PROBLEM_TEMPLATES.length - 1];
}

export const SEVERITY_LABELS: Record<ProblemSeverity, string> = { critical: 'Critical', action: 'Action needed', waiting: 'Waiting' };
export const STATUS_LABELS: Record<ProblemStatus, string> = {
  open: 'Open',
  escalated_to_carrier: 'Escalated to carrier',
  pending_external: 'Waiting on someone else',
  closed: 'Closed',
};
export const MONEY_LABELS: Record<MoneyKind, string> = { detention: 'Detention', layover: 'Layover', lumper: 'Lumper reimbursement', tonu: 'TONU', driver_assist: 'Driver assist' };

export function brokerMessageFor(t: ProblemTemplate, loadNumber: string): string {
  return t.brokerMessage.replaceAll('{load}', loadNumber || '___');
}

/** A new problem from its template. */
export function newProblem(
  type: ProblemType,
  base: Pick<ProblemFields, 'loadId' | 'loadNumber' | 'carrierId' | 'carrierName' | 'truckId' | 'reportedBy' | 'reportedAt' | 'location' | 'description' | 'owner' | 'dueAt'>
): ProblemFields {
  const t = problemTemplate(type);
  return {
    ...base,
    type,
    title: t.label,
    severity: t.severity,
    status: 'open',
    steps: {},
    notes: [],
    money: t.money ? { kind: t.money, amount: null, status: 'requested', writtenProof: '', confirmedBy: '', confirmedAt: null, receiptReceived: false } : null,
    counts: t.counts ? { expected: null, actual: null, unit: 'pieces' } : null,
    closeReason: '',
    closedAt: null,
    closedBy: '',
  };
}

export const isOpen = (p: Pick<ProblemFields, 'status'>) => p.status !== 'closed';

/** Why this problem cannot be closed yet (empty = it can be closed). */
export function closeBlockers(p: ProblemFields, closeReason: string): string[] {
  const out: string[] = [];
  if (!closeReason.trim()) out.push('Write how it was resolved (close reason)');
  if (p.money && p.money.status === 'requested') out.push(`${MONEY_LABELS[p.money.kind]}: mark it confirmed in writing or denied first`);
  if (p.money?.kind === 'lumper' && p.money.status === 'confirmed_in_writing' && !p.money.receiptReceived) out.push('Lumper receipt not received yet');
  return out;
}

/** Can money from this problem go on an invoice? Only when the broker confirmed it in writing (and a lumper receipt exists). */
export function moneyCounts(p: Pick<ProblemFields, 'money'>): boolean {
  const m = p.money;
  if (!m || m.status !== 'confirmed_in_writing' || m.amount === null || !m.writtenProof.trim()) return false;
  return m.kind !== 'lumper' || m.receiptReceived;
}

/** Plain words for the money's state. */
export function moneyText(p: Pick<ProblemFields, 'money'>): string {
  const m = p.money;
  if (!m) return '';
  const amt = m.amount === null ? 'amount unknown' : `$${m.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
  if (m.status === 'denied') return `${MONEY_LABELS[m.kind]} ${amt}: denied, not counted`;
  if (!moneyCounts(p)) {
    const why = m.status === 'requested' ? 'not confirmed in writing' : !m.writtenProof.trim() ? 'written proof missing' : m.amount === null ? 'amount missing' : 'receipt missing';
    return `${MONEY_LABELS[m.kind]} ${amt}: ${why}, NOT counted yet`;
  }
  return `${MONEY_LABELS[m.kind]} ${amt}: confirmed in writing, counts`;
}

/** Open problems that stop the load moving to its next stage. */
export function blockingProblems(problems: Pick<Problem, 'type' | 'status' | 'severity' | 'title'>[]): string[] {
  return problems.filter((p) => isOpen(p) && (p.severity === 'critical' || problemTemplate(p.type).blocksLoad)).map((p) => p.title);
}

/** Overdue: open and past its due time. */
export function isOverdue(p: Pick<ProblemFields, 'status' | 'dueAt'>, now: number): boolean {
  return isOpen(p) && Boolean(p.dueAt) && new Date(p.dueAt as string).getTime() < now;
}
