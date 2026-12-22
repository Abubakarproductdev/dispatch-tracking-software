/**
 * The main steps of a load, as separate cards. No step waits for another one:
 * each can be opened, checked and marked at any time. The tasks inside come from
 * `loadWorkflow`, so a tick here is the same tick everywhere else in the app.
 *
 * Marking a whole step by hand is only a note for yourself. It never ticks the safety
 * checks inside it, and it never unlocks booking or closing. Pure: no file or network access.
 */
import { approvalState, rcState } from '@/lib/booking';
import { getCarrierSetup } from '@/lib/brokers';
import type { TaskView, Tool, Workflow, WorkflowContext } from '@/lib/loadWorkflow';
import { docState, isUsable } from '@/lib/documents';
import { bolProblems, checkCallStatus, hasStatus, lastUpdate } from '@/lib/tracking';
import type { DocType } from '@/types/document';
import type { LoadFields } from '@/types/loadRecord';

export type MainStepId =
  | 'load' | 'truck' | 'packet' | 'rc'
  | 'sign' | 'brief' | 'route' | 'bol'
  | 'track' | 'broker' | 'delivery' | 'pay';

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

export const MAIN_GROUPS: { title: string; steps: MainStepId[] }[] = [
  { title: 'Book', steps: ['load', 'truck', 'packet', 'rc'] },
  { title: 'Get ready', steps: ['sign', 'brief', 'route', 'bol'] },
  { title: 'On the road and paid', steps: ['track', 'broker', 'delivery', 'pay'] },
];

export const MAIN_STEPS: MainStepRule[] = [
  {
    id: 'load', title: 'Load and broker', tools: [], papers: [],
    tasks: {
      'info.broker': 'Broker contact', 'info.broker_checked': 'Broker is real', 'info.number': 'Load number', 'info.addresses': 'Addresses',
      'info.times': 'Dates and times', 'info.freight': 'Freight and weight', 'info.rate': 'Rate', 'info.fit': 'Fits the truck', 'info.extras': 'Extra pay agreed',
    },
  },
  {
    id: 'truck', title: 'Truck and driver', tools: ['assign', 'carrier_ok', 'hours'], papers: [],
    tasks: { 'info.truck': 'Truck picked', 'tell.driver': 'Driver picked', 'info.sent_carrier': 'Load sent to carrier', 'info.carrier_ok': 'Carrier said yes', 'tell.hours': 'Driver has hours', 'tell.carrier': 'Carrier told: booked' },
  },
  {
    id: 'packet', title: 'Carrier packet', tools: ['packet'], papers: ['carrier_packet'],
    tasks: { 'packet.ask': 'Already set up?', 'packet.received': 'Packet received', 'packet.filled': 'Filled in', 'packet.docs': 'W-9, insurance, MC added', 'packet.coi': 'Insurance names broker', 'packet.sent': 'Sent back', 'packet.approved': 'Broker approved' },
  },
  {
    id: 'rc', title: 'Get the RC', tools: ['rc'], papers: ['rate_confirmation'],
    tasks: { 'rc.request': 'Asked for it', 'rc.received': 'Received', 'rc.review': 'Every line checked', 'rc.fix': 'Mistakes corrected' },
  },
  {
    id: 'sign', title: 'Sign documents', tools: [], papers: ['carrier_packet', 'rate_confirmation', 'rate_confirmation_signed'],
    tasks: { 'packet.signed': 'Agreement signed', 'rc.small_print': 'Small print read', 'rc.available': 'Load still open', 'rc.signed': 'RC signed', 'rc.sent_back': 'Signed RC sent', 'rc.stored': 'Signed copy saved' },
  },
  {
    id: 'brief', title: 'Brief the driver', tools: ['sheet'], papers: [],
    tasks: { 'tell.pu_number': 'Pickup number', 'tell.sheet': 'Sheet sent', 'tell.ack': 'Driver confirmed', 'tell.trailer': 'Trailer ready', 'tell.reefer': 'Reefer pre-cooled', 'tell.advance': 'Fuel advance' },
  },
  {
    id: 'route', title: 'Route and weather', tools: [], papers: [],
    tasks: { 'info.route': 'Route checked', 'pre.roads': 'Checked before pickup', 'go.weather': 'Checked on the road', 'go.parking': 'Parking planned' },
  },
  {
    id: 'bol', title: 'Pickup and BOL', tools: ['bol'], papers: ['bol', 'photo'],
    tasks: { 'pre.checkin': 'Checked in', 'post.bol': 'BOL photo', 'post.match': 'BOL matches', 'post.seal': 'Seal number', 'post.photos': 'Freight photos', 'post.weight': 'Truck scaled', 'post.reefer': 'Temperature right', 'post.detention': 'Detention asked' },
  },
  {
    id: 'track', title: 'Track the driver', tools: ['tracking'], papers: [],
    tasks: {
      'tell.tracking': 'Tracking agreed', 'tell.app': 'App accepted', 'pre.left': 'On the way', 'pre.arrived': 'At pickup', 'pre.loaded': 'Loaded', 'post.departed': 'Left pickup',
      'go.rolling': 'In transit', 'go.calls': 'Check calls on time', 'go.hours': 'Hours checked', 'go.reefer': 'Temperature checked', 'del.arrived': 'At delivery', 'del.unloaded': 'Unloaded', 'del.tracking_off': 'App turned off',
    },
  },
  {
    id: 'broker', title: 'Update the broker', tools: ['broker_update'], papers: [],
    tasks: {
      'tell.broker_driver': 'Driver details sent', 'pre.eta': 'Pickup ETA sent', 'pre.late': 'Told: running late', 'pre.told_arrived': 'Told: at pickup', 'pre.detention': 'Pickup detention warned', 'post.broker': 'Told: loaded',
      'go.broker': 'Position updates', 'go.delay': 'Told: delay', 'del.told_arrived': 'Told: at delivery', 'del.detention': 'Delivery detention warned', 'del.broker': 'Told: delivered',
    },
  },
  {
    id: 'delivery', title: 'Delivery and POD', tools: [], papers: ['pod', 'lumper_receipt'],
    tasks: { 'go.delivery_info': 'Delivery details', 'del.pod': 'Signed POD', 'del.exceptions': 'No damage noted', 'del.lumper': 'Lumper receipt', 'go.next_load': 'Next load' },
  },
  {
    id: 'pay', title: 'Get paid', tools: ['invoice', 'closing'], papers: ['rate_confirmation_signed', 'bol', 'pod', 'lumper_receipt'],
    tasks: {
      'pay.files': 'Papers together', 'pay.lumper': 'Lumper receipt added', 'pay.extras': 'Extras approved', 'pay.invoice': 'Invoice made', 'pay.sent': 'Invoice sent', 'pay.received': 'Papers accepted',
      'pay.due': 'Payment date', 'pay.paid': 'Paid in full', 'pay.short': 'Short pay sorted', 'pay.fee': 'Own fee billed', 'pay.closed': 'Load closed',
    },
  },
];

export const MAIN_MARK = 'main.';
const STEP_OF_TASK = new Map(MAIN_STEPS.flatMap((s) => Object.keys(s.tasks).map((id) => [id, s.id] as const)));
export const mainStepOf = (taskId: string): MainStepId => STEP_OF_TASK.get(taskId) ?? 'load';
/** Did someone mark the whole step as done? */
export const isMarked = (load: Pick<LoadFields, 'checks'>, id: MainStepId) => Boolean(load.checks[`${MAIN_MARK}${id}`]);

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

/** Short warnings. The step stays open for work. */
function warningFor(id: MainStepId, x: WorkflowContext): string | null {
  const { load } = x;
  const signed = Boolean(load.checks['rc.signed']);
  const rolling = hasStatus(load, 'loaded');
  const onFile = (t: DocType) => isUsable(docState((x.docs ?? []) as Parameters<typeof docState>[0], t));
  switch (id) {
    case 'truck':
      if (approvalState(load).state === 'stale') return 'Terms changed: ask the carrier again';
      return approvalState(load).state === 'rejected' ? 'Carrier said no' : null;
    case 'packet':
      return x.broker && load.carrierId && getCarrierSetup(x.broker, load.carrierId).status === 'rejected' ? 'Broker said no' : null;
    case 'rc':
    case 'sign': {
      const rc = rcState(load).state;
      return rc === 'wrong' ? 'RC has mistakes: do not sign' : rc === 'stale' ? 'Load changed: get a new RC' : null;
    }
    case 'brief':
    case 'track':
      if (!signed && !rolling) return 'RC not signed: do not send the truck';
      return id === 'track' && checkCallStatus(load, new Date(x.now)).state === 'overdue' ? 'Check call is late' : null;
    case 'bol': {
      if (bolProblems(load.tracking?.bol ?? null, load.call).length) return 'BOL does not match: do not leave';
      return rolling && !load.tracking?.bol?.photoReceived && !onFile('bol') ? 'Loaded, no BOL yet' : null;
    }
    case 'broker': {
      const last = lastUpdate(load);
      return last && last.status !== 'check_call' && !last.brokerUpdated ? 'Broker not told yet' : null;
    }
    case 'delivery':
      return hasStatus(load, 'delivered') && !onFile('pod') ? 'Delivered, no POD yet' : null;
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
    const mark = x.load.checks[`${MAIN_MARK}${s.id}`] ?? null;
    const late = mark ? 0 : tasks.filter((t) => t.status === 'delayed').length;
    const state = mark || done === tasks.length ? 'done' : late ? 'late' : done > 0 ? 'doing' : 'open';
    return { id: s.id, title: s.title, tools: s.tools, papers: s.papers, tasks, extras: all.filter((t) => t.optional), done, total: tasks.length, late, state, mark, warning: warningFor(s.id, x) };
  });
}
