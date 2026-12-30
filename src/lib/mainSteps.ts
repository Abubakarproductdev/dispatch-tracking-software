/**
 * The work of a load in three sessions: book it, move it, get paid. Ticking a step leads
 * to the next one, but no step is locked: each can be opened, checked and marked at any time. The tasks inside come from
 * `loadWorkflow`, so a tick here is the same tick everywhere else in the app.
 *
 * Marking a whole step by hand is only a note for yourself. It never ticks the safety
 * checks inside it, and it never unlocks booking or closing. Pure: no file or network access.
 */
import { approvalState, rcState } from '@/lib/booking';
import { getCarrierSetup } from '@/lib/brokers';
import { isBooked, timeLeft } from '@/lib/deal';
import type { TaskView, Tool, Workflow, WorkflowContext } from '@/lib/loadWorkflow';
import { docState, isUsable } from '@/lib/documents';
import { bolProblems, checkCallStatus, hasStatus, lastUpdate } from '@/lib/tracking';
import { routeCheckState } from '@/lib/routeCheck';
import type { DocType } from '@/types/document';
import type { LoadFields, LoadStage } from '@/types/loadRecord';

export type MainStepId =
  | 'load' | 'route_time' | 'rate' | 'check' | 'call'
  | 'packet' | 'rate_con' | 'brief' | 'pickup' | 'bol' | 'track' | 'delivery'
  | 'invoice' | 'send' | 'money' | 'close';

export type SessionId = 'book' | 'move' | 'paid';

interface MainStepRule {
  id: MainStepId;
  title: string;
  /** Task id → a label of a few words. The long text stays behind the task. */
  tasks: Record<string, string>;
  /** Forms shown when the step is open. */
  tools: Tool[];
  /** Papers that belong to this step. */
  papers: DocType[];
}

/** The three big parts of every load, in order. Each has its own page: `list` is its name in the menu, `stages` the office stages it looks after. */
export const SESSIONS: { id: SessionId; title: string; list: string; steps: MainStepId[]; stages: LoadStage[] }[] = [
  { id: 'book', title: 'Book the load', list: 'Book loads', steps: ['load', 'route_time', 'rate', 'check', 'call'], stages: ['found', 'waiting_carrier_ok'] },
  { id: 'move', title: 'Move the load', list: 'Move loads', steps: ['packet', 'rate_con', 'brief', 'pickup', 'bol', 'track', 'delivery'], stages: ['broker_setup', 'rc_check', 'booked', 'driver_sheet_sent', 'going_to_pickup', 'loaded', 'in_transit'] },
  { id: 'paid', title: 'Get paid', list: 'Get paid', steps: ['invoice', 'send', 'money', 'close'], stages: ['delivered', 'invoiced', 'paid'] },
];

export const MAIN_STEPS: MainStepRule[] = [
  // ---- 1. Book the load ----
  {
    id: 'load', title: 'Load details', tools: ['assign'], papers: [],
    tasks: {
      'info.addresses': 'Pickup and delivery', 'info.times': 'Dates and times', 'info.freight': 'Freight and weight',
      'info.truck': 'Truck picked', 'tell.driver': 'Driver picked', 'info.fit': 'Fits the truck', 'info.carrier_checked': 'Carrier authority active',
    },
  },
  {
    id: 'route_time', title: 'Route and time', tools: ['route_time'], papers: [],
    tasks: { 'info.miles': 'Miles known', 'info.time_fit': 'Enough time', 'info.route': 'Route picked', 'info.weather': 'Weather checked' },
  },
  {
    id: 'rate', title: 'Rate and profit', tools: ['rate_check'], papers: [],
    tasks: { 'info.rate': 'Offer written down', 'rate.minimum': 'Above the minimum', 'rate.lane': 'Lane rate compared', 'rate.reload': 'Next load near there?' },
  },
  {
    id: 'check', title: 'Check the broker', tools: ['broker_vet'], papers: [],
    tasks: { 'vet.authority': 'MC is active', 'vet.bond': 'Bond on file', 'vet.credit': 'Pays on time', 'info.broker': 'Contact saved', 'info.broker_checked': 'Phone and email match', 'vet.terms': 'Payment terms', 'vet.warnings': 'No warnings' },
  },
  {
    id: 'call', title: 'Call the broker', tools: ['deal'], papers: [],
    tasks: { 'info.number': 'Load number', 'info.extras': 'Extra pay agreed', 'call.repeat': 'Terms repeated', 'info.sent_carrier': 'Driver asked', 'info.carrier_ok': 'Driver said yes', 'call.booked': 'Booked' },
  },
  // ---- 2. Move the load ----
  {
    id: 'packet', title: 'Carrier packet', tools: ['packet'], papers: ['carrier_packet'],
    tasks: { 'packet.ask': 'Already set up?', 'packet.received': 'Packet received', 'packet.filled': 'Filled in', 'packet.docs': 'W-9, insurance, MC added', 'packet.coi': 'Insurance names broker', 'packet.signed': 'Agreement signed', 'packet.sent': 'Sent back', 'packet.approved': 'Broker approved' },
  },
  {
    id: 'rate_con', title: 'Rate confirmation', tools: ['rc'], papers: ['rate_confirmation', 'rate_confirmation_signed'],
    tasks: { 'rc.request': 'Asked for it', 'rc.received': 'Received', 'rc.review': 'Every line checked', 'rc.fix': 'Mistakes corrected', 'rc.small_print': 'Small print read', 'rc.available': 'Load still open', 'rc.signed': 'Signed', 'rc.sent_back': 'Sent back', 'rc.stored': 'Signed copy saved' },
  },
  {
    id: 'brief', title: 'Tell the driver', tools: ['sheet', 'gps_check', 'hours'], papers: [],
    tasks: {
      'tell.carrier': 'Carrier told: booked', 'tell.pu_number': 'Pickup number', 'tell.sheet': 'Sheet sent', 'tell.ack': 'Driver confirmed', 'tell.gps': 'Truck GPS checked', 'tell.hours': 'Driver has hours', 'tell.trailer': 'Trailer ready', 'tell.reefer': 'Reefer pre-cooled',
      'tell.broker_driver': 'Broker has driver details', 'tell.tracking': 'Tracking agreed', 'tell.app': 'App accepted', 'tell.advance': 'Fuel advance',
    },
  },
  {
    id: 'pickup', title: 'Go to pickup', tools: ['on_the_road'], papers: [],
    tasks: { 'pre.left': 'On the way', 'pre.eta': 'Broker has the ETA', 'pre.near': 'Broker told: 15 min away', 'pre.arrived': 'At the shipper', 'pre.told_arrived': 'Broker told: arrived', 'pre.checkin': 'Checked in', 'pre.late': 'Broker told: late', 'pre.roads': 'Roads checked today' },
  },
  {
    id: 'bol', title: 'Load and BOL', tools: ['on_the_road', 'bol'], papers: ['bol', 'photo'],
    tasks: { 'pre.detention': 'Detention warned', 'pre.loaded': 'Loaded', 'post.bol': 'BOL photo', 'post.match': 'BOL matches', 'post.seal': 'Seal number', 'post.weight': 'Truck scaled', 'post.reefer': 'Temperature right', 'post.departed': 'Left the shipper', 'post.broker': 'Broker told: loaded', 'post.detention': 'Detention asked', 'post.photos': 'Freight photos' },
  },
  {
    id: 'track', title: 'Track and update', tools: ['on_the_road'], papers: [],
    tasks: { 'go.rolling': 'In transit', 'go.calls': 'Check calls on time', 'go.broker': 'Broker updated', 'go.hours': 'Hours checked', 'go.weather': 'Weather checked today', 'go.reefer': 'Temperature checked', 'go.delay': 'Delay: broker told', 'go.parking': 'Parking planned' },
  },
  {
    id: 'delivery', title: 'Deliver and POD', tools: ['on_the_road'], papers: ['pod', 'lumper_receipt'],
    tasks: { 'go.delivery_info': 'Delivery details', 'del.arrived': 'At the receiver', 'del.told_arrived': 'Broker told: arrived', 'del.detention': 'Detention warned', 'del.unloaded': 'Unloaded', 'del.pod': 'Signed POD', 'del.exceptions': 'No damage noted', 'del.broker': 'Broker told: delivered', 'del.lumper': 'Lumper receipt', 'del.tracking_off': 'App turned off' },
  },
  // ---- 3. Get paid ----
  {
    id: 'invoice', title: 'Make the invoice', tools: ['pay_to', 'invoice'], papers: [],
    tasks: { 'pay.who': 'Who pays?', 'pay.factor': 'Factoring details', 'pay.bank': 'Voided check to broker', 'pay.invoice': 'Invoice made', 'pay.extras': 'Extras approved' },
  },
  {
    id: 'send', title: 'Send the papers', tools: ['invoice'], papers: ['rate_confirmation_signed', 'bol', 'pod', 'lumper_receipt', 'detention_evidence'],
    tasks: { 'pay.files': 'Papers together', 'pay.lumper': 'Lumper receipt added', 'pay.sent': 'Invoice sent', 'pay.noa': 'NOA sent to broker', 'pay.noa_ok': 'Broker updated who to pay', 'pay.received': 'Papers accepted' },
  },
  {
    id: 'money', title: 'Receive the money', tools: ['invoice'], papers: [],
    tasks: { 'pay.due': 'Payment date', 'pay.paid': 'Paid in full', 'pay.match': 'Amount matches', 'pay.short': 'Short pay sorted' },
  },
  {
    id: 'close', title: 'Close, next load', tools: ['closing', 'next_load'], papers: [],
    tasks: { 'pay.record': 'Result written down', 'pay.closed': 'Load closed', 'go.next_load': 'Next load', 'pay.fee': 'Own fee billed' },
  },
];

export const sessionOf = (id: MainStepId): SessionId => SESSIONS.find((s) => s.steps.includes(id))!.id;
/** The step after this one, also into the next session. */
export const stepAfter = (id: MainStepId): MainStepId | null => MAIN_STEPS[MAIN_STEPS.findIndex((s) => s.id === id) + 1]?.id ?? null;
/** The first step that is not done: where to go on. */
export const currentStep = (steps: Pick<MainStep, 'id' | 'state'>[]): MainStepId | null => steps.find((s) => s.state !== 'done')?.id ?? null;

export const MAIN_MARK = 'main.';

/** The section a load is in, or why it is in none of them. */
export type LoadSpace = SessionId | 'not_booked' | 'closed';

/**
 * Every load is in one section at a time. Booking ends with Book, moving ends with the POD
 * (or when you mark the delivery step as done), getting paid ends when the load is closed.
 */
export function spaceOf(load: Pick<LoadFields, 'stage' | 'stageBeforeException' | 'checks' | 'tracking' | 'closing' | 'plan'>, docs: Parameters<typeof docState>[0]): LoadSpace {
  if (load.closing?.closedAt) return 'closed';
  if (load.stage === 'cancelled' || load.stage === 'carrier_rejected' || load.plan?.decision?.result === 'not_booked') return 'not_booked';
  if (load.stage === 'tonu') return 'paid';
  if (!isBooked(load)) return 'book';
  const stage = load.stage === 'problem' ? (load.stageBeforeException ?? 'found') : load.stage;
  const delivered = stage === 'delivered' || hasStatus(load, 'delivered');
  const done = stage === 'invoiced' || stage === 'paid' || isMarked(load, 'delivery') || (delivered && isUsable(docState(docs, 'pod')));
  return done ? 'paid' : 'move';
}
/** The page to open a load on. A load that is over opens where it ended. */
export const pageOf = (space: LoadSpace): SessionId => (space === 'closed' ? 'paid' : space === 'not_booked' ? 'book' : space);
const STEP_OF_TASK = new Map(MAIN_STEPS.flatMap((s) => Object.keys(s.tasks).map((id) => [id, s.id] as const)));
export const mainStepOf = (taskId: string): MainStepId => STEP_OF_TASK.get(taskId) ?? 'load';
/** Did someone mark the whole step as done? */
export const isMarked = (load: Pick<LoadFields, 'checks'>, id: MainStepId) => Boolean(load.checks[`${MAIN_MARK}${id}`]);

/** Which part of the trip a step is about, for its status buttons. */
export const TRIP_STATUSES = {
  pickup: ['going_to_pickup', 'at_pickup'],
  bol: ['loaded', 'in_transit'],
  track: ['in_transit', 'at_delivery'],
  delivery: ['at_delivery', 'delivered'],
} as const;
export type TripStep = keyof typeof TRIP_STATUSES;

export interface MainTask extends TaskView {
  label: string;
}

export interface MainStep {
  id: MainStepId;
  title: string;
  tools: Tool[];
  papers: DocType[];
  /** The ones that count. */
  tasks: MainTask[];
  /** Only if needed. */
  extras: MainTask[];
  done: number;
  total: number;
  late: number;
  state: 'open' | 'doing' | 'done' | 'late';
  /** Marked as a whole by a person. */
  mark: { by: string; at: string } | null;
  /** One short safety line, or null. It warns; it does not lock the step. */
  warning: string | null;
}

/** The driver reported something and the broker has not heard it. */
const lateToTell = (load: WorkflowContext['load']) => {
  const last = lastUpdate(load);
  return last && last.status !== 'check_call' && !last.brokerUpdated ? 'Broker not told yet' : null;
};

const BEFORE_READY: string[] = ['found', 'waiting_carrier_ok', 'broker_setup', 'rc_check'];

/** Short warnings. The step stays open for work. */
function warningFor(id: MainStepId, x: WorkflowContext): string | null {
  const { load } = x;
  const signed = Boolean(load.checks['rc.signed']);
  const rolling = hasStatus(load, 'loaded');
  const onFile = (t: DocType) => isUsable(docState((x.docs ?? []) as Parameters<typeof docState>[0], t));
  switch (id) {
    case 'load':
      return isBooked(load) && approvalState(load).state === 'stale' ? 'Terms changed: ask the driver again' : null;
    case 'route_time': {
      const spare = timeLeft(load);
      const route = load.plan?.routes.find((r) => r.id === load.plan?.chosenRouteId);
      return spare !== null && spare < 0 ? 'Not enough time' : route?.facts?.limits.length ? 'Route not allowed for this truck' : load.routePlan?.level === 'red' ? 'Dangerous weather on the route' : null;
    }
    case 'call':
      return approvalState(load).state === 'rejected' ? 'Driver said no' : null;
    case 'packet':
      if (!isBooked(load)) return null;
      return x.broker && load.carrierId && getCarrierSetup(x.broker, load.carrierId).status === 'rejected' ? 'Broker said no' : null;
    case 'rate_con': {
      const rc = rcState(load).state;
      return rc === 'wrong' ? 'RC has mistakes: do not sign' : rc === 'stale' ? 'Load changed: get a new RC' : null;
    }
    case 'brief': {
      const gps = routeCheckState(load);
      if (!hasStatus(load, 'delivered') && (gps === 'different' || gps === 'changed')) return gps === 'different' ? 'Driver’s GPS shows another way' : 'Route changed: driver must check it again';
      // The stage goes to “RC signed” by itself when every booking check is fine.
      return signed && isBooked(load) && !rolling && BEFORE_READY.includes(load.stage) ? 'Checks still open: see “needed for the next stage” under the steps' : null;
    }
    case 'pickup':
      if (!signed && !rolling) return isBooked(load) ? 'RC not signed: do not send the truck' : null;
      return lateToTell(load) ?? null;
    case 'bol': {
      if (bolProblems(load.tracking?.bol ?? null, load.call).length) return 'BOL does not match: do not leave';
      return rolling && !load.tracking?.bol?.photoReceived && !onFile('bol') ? 'Loaded, no BOL yet' : null;
    }
    case 'track':
      return checkCallStatus(load, new Date(x.now)).state === 'overdue' ? 'Check call is late' : rolling ? lateToTell(load) : null;
    case 'delivery':
      return hasStatus(load, 'delivered') && !onFile('pod') ? 'Delivered, no POD yet' : null;
    // A tick must not hide that the money has not come.
    case 'send':
      return load.checks[`${MAIN_MARK}send`] && (x.invoice?.state ?? 'draft') === 'draft' ? 'Invoice not sent yet' : null;
    case 'money':
      if (x.invoice?.state === 'short_paid') return 'Paid less than the invoice';
      return load.checks[`${MAIN_MARK}money`] && x.invoice?.state !== 'paid' ? 'Not paid in full yet' : null;
    default:
      return null;
  }
}

export function getMainSteps(x: WorkflowContext, flow: Workflow): MainStep[] {
  const byId = new Map(flow.steps.flatMap((s) => s.tasks).map((t) => [t.id, t]));
  return MAIN_STEPS.map((s) => {
    const all = Object.entries(s.tasks).flatMap(([id, label]) => {
      const t = byId.get(id);
      return t ? [{ ...t, label }] : [];
    });
    const tasks = all.filter((t) => !t.optional);
    const done = tasks.filter((t) => t.done).length;
    // Only the Book button finishes the call: a tick is not a booking.
    const mark = s.id === 'call' ? null : (x.load.checks[`${MAIN_MARK}${s.id}`] ?? null);
    const late = mark ? 0 : tasks.filter((t) => t.status === 'delayed').length;
    const state = mark || done === tasks.length || (s.id === 'call' && isBooked(x.load)) ? 'done' : late ? 'late' : done > 0 ? 'doing' : 'open';
    return { id: s.id, title: s.title, tools: s.tools, papers: s.papers, tasks, extras: all.filter((t) => t.optional), done, total: tasks.length, late, state, mark, warning: warningFor(s.id, x) };
  });
}
