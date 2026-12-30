/**
 * The whole job of one load, as 9 steps and their small tasks.
 *
 * A task is done in one of three ways:
 *  - "auto": the app sees it in the load's data (rate confirmation check, tracking, documents, invoice…)
 *  - "check": the same tick the stage checklist uses, so nothing has to be ticked twice
 *  - otherwise the dispatcher marks it done, and the app saves who and when.
 * No network or file access here.
 */
import { approvalState, rcState, zonedToUtc } from '@/lib/booking';
import { getCarrierSetup } from '@/lib/brokers';
import { isBooked, timeLeft } from '@/lib/deal';
import { docState, isUsable } from '@/lib/documents';
import { chosenRoute, routeCheckState } from '@/lib/routeCheck';
import { isExceptionStage, type LoadContext } from '@/lib/loadStages';
import { bolComplete, bolProblems, checkCallStatus, hasStatus } from '@/lib/tracking';
import type { DocType } from '@/types/document';
import type { CallDetails, LoadFields, LoadStage, TaskMark, TaskStatus } from '@/types/loadRecord';

/** The tool on the load page that does this task. */
export type Tool = 'assign' | 'carrier_ok' | 'packet' | 'rc' | 'sheet' | 'hours' | 'tracking' | 'bol' | 'invoice' | 'route' | 'documents' | 'details' | 'carrier' | 'problems' 
  | 'broker_update' | 'closing' | 'route_time' | 'rate_check' | 'broker_vet' | 'deal' | 'on_the_road' | 'pay_to' | 'next_load' | 'gps_check';

export type WorkflowContext = Omit<LoadContext, 'load'> & {
  load: LoadContext['load'] & Pick<LoadFields, 'tasks' | 'hos' | 'tracking' | 'brokerName' | 'carrierName'> & { routePlan?: LoadFields['routePlan']; routeCheck?: LoadFields['routeCheck'] };
  now: number;
  /** For ready-made messages. */
  driverName?: string;
  /** Who pays the carrier, from the carrier's record. null = not set there. */
  payTo?: 'factoring' | 'direct' | null;
};

interface TaskRule {
  id: string;
  name: string;
  description: string;
  /** What to look at, point by point. */
  checks?: string[];
  /** An official page that helps with it. */
  link?: { label: string; href: string };
  /** Who does it. */
  who: 'Dispatcher' | 'Driver' | 'Carrier' | 'Broker';
  auto?: (x: WorkflowContext) => boolean;
  /** Id in load.checks. */
  check?: string;
  due?: (x: WorkflowContext) => number | null;
  /** Left out when this load does not need it. */
  applies?: (x: WorkflowContext) => boolean;
  /** Good to do, but not counted as missing. */
  optional?: boolean;
  tool?: Tool;
  doc?: DocType;
  /** A message the dispatcher can copy and send. */
  message?: { to: 'broker' | 'driver' | 'carrier'; text: (x: WorkflowContext) => string };
}

interface StepRule {
  id: number;
  title: string;
  /** What this step is for, in one sentence. */
  goal: string;
  /** When to stop and not go on. */
  stop: string;
  /** The load stages this step covers. */
  stages: LoadStage[];
  tools: Tool[];
  tasks: TaskRule[];
}

const HOUR = 3_600_000;
const MIN = 60_000;
const filled = (v: string | null | undefined) => Boolean(v && v.trim());

/** The normal stage, also while a problem is open or the load was stopped. */
export const workStage = (load: Pick<LoadFields, 'stage' | 'stageBeforeException'>): LoadStage =>
  isExceptionStage(load.stage) ? (load.stageBeforeException ?? 'found') : load.stage;

const stopOf = (c: CallDetails, type: 'pickup' | 'delivery') => {
  const list = c.stops.map((s, i) => ({ ...s, index: i })).filter((s) => s.type === type);
  return type === 'pickup' ? list[0] : list[list.length - 1];
};
/** Start or end of the appointment (UTC ms), or null when the date or time is unknown. */
const appointment = (x: WorkflowContext, type: 'pickup' | 'delivery', edge: 'start' | 'end'): number | null => {
  const s = stopOf(x.load.call, type);
  const time = edge === 'end' ? s?.endTime || s?.startTime : s?.startTime || s?.endTime;
  return s?.date && time ? zonedToUtc(s.date, time, s.timeZone) : null;
};
const before = (at: number | null, hours: number) => (at === null ? null : at - hours * HOUR);
const statusAt = (x: WorkflowContext, status: string): number | null => {
  const u = x.load.tracking?.updates.find((y) => y.status === status);
  return u ? Date.parse(u.at) : null;
};
const after = (at: number | null, minutes: number) => (at === null ? null : at + minutes * MIN);
const times = (x: WorkflowContext, type: 'pickup' | 'delivery') => {
  const s = stopOf(x.load.call, type);
  return s ? (x.load.tracking?.stopTimes[String(s.index)] ?? null) : null;
};
const freeHours = (x: WorkflowContext) => Number(x.load.call.accessorials.detention.freeTimeHours || NaN);
/** 30 minutes before the free waiting time ends. */
const detentionDue = (x: WorkflowContext, type: 'pickup' | 'delivery') => {
  const arrived = times(x, type)?.arrivedAt;
  const free = freeHours(x);
  return arrived && Number.isFinite(free) ? Date.parse(arrived) + free * HOUR - 30 * MIN : null;
};
const leftInTime = (x: WorkflowContext, type: 'pickup' | 'delivery') => {
  const t = times(x, type);
  const free = freeHours(x);
  return Boolean(t?.arrivedAt && t.departedAt && Number.isFinite(free) && Date.parse(t.departedAt) - Date.parse(t.arrivedAt) <= free * HOUR);
};
const hasDoc = (x: WorkflowContext, type: DocType) => isUsable(docState((x.docs ?? []) as { type: DocType; status: ReturnType<typeof docState> }[], type));
const packet = (x: WorkflowContext) => (x.broker && x.load.carrierId ? getCarrierSetup(x.broker, x.load.carrierId).status : 'not_sent');
const isReefer = (x: WorkflowContext) => x.load.call.loadBasics.equipmentRequired === 'reefer' || x.load.call.loadBasics.reeferTempMinF !== null;
const lumperPossible = (x: WorkflowContext) => x.load.call.lumper.expected !== 'no';
const ref = (x: WorkflowContext) => (filled(x.load.brokerLoadNumber) ? `load ${x.load.brokerLoadNumber}` : 'our load');
const city = (x: WorkflowContext, type: 'pickup' | 'delivery') => {
  const s = stopOf(x.load.call, type);
  return s && filled(s.city) ? `${s.city.trim()}${s.state ? `, ${s.state}` : ''}` : type;
};
const latest = (x: WorkflowContext) => x.load.tracking?.updates[x.load.tracking.updates.length - 1];
/** Some brokers send no packet. Then there is nothing to do in that step. */
const wantsPacket = (x: WorkflowContext) => x.load.call.terms?.packetRequired !== 'no';
const factoring = (x: WorkflowContext) => x.payTo === 'factoring';
const milesKnown = (x: WorkflowContext) => x.load.call.miles.loadedMiles !== null && x.load.call.miles.deadheadToPickup !== null;
/** Pay per mile driven, empty miles included. */
const perTotalMile = (x: WorkflowContext) => {
  const { miles, rate } = x.load.call;
  const total = (miles.loadedMiles ?? 0) + (miles.deadheadToPickup ?? 0) + (miles.emptyAfterDelivery ?? 0) + (miles.extraRepositionMiles ?? 0);
  return rate.brokerBaseRate !== null && total > 0 ? (rate.brokerBaseRate + (rate.confirmedAdditionalCarrierPay ?? 0)) / total : null;
};
const hi = (x: WorkflowContext) => `Hi${filled(x.load.call.broker.contactName) ? ` ${x.load.call.broker.contactName.trim()}` : ''},`;
const driverHi = (x: WorkflowContext) => `Hi${x.driverName ? ` ${x.driverName}` : ''},`;
const toBroker = (text: (x: WorkflowContext) => string): TaskRule['message'] => ({ to: 'broker', text: (x) => `${hi(x)} ${text(x)}` });
const toDriver = (text: (x: WorkflowContext) => string): TaskRule['message'] => ({ to: 'driver', text: (x) => `${driverHi(x)} ${text(x)}` });

export const WORKFLOW: StepRule[] = [
  {
    id: 1,
    title: 'Check the load',
    goal: 'The load is only promised on the phone. Write everything down, check the broker, and get the carrier’s yes.',
    stop: 'Stop if the broker does not check out, or the carrier has not said yes to this exact rate.',
    stages: ['found', 'waiting_carrier_ok'],
    tools: ['assign', 'carrier_ok'],
    tasks: [
      { id: 'info.broker', name: 'Save the broker and the contact person', description: 'Company name plus a phone number or email you can reach today.', who: 'Dispatcher', auto: (x) => filled(x.load.call.broker.companyName) && (filled(x.load.call.broker.phone) || filled(x.load.call.broker.email)), tool: 'details' },
      { id: 'info.broker_checked', name: 'Check that the broker is real', description: 'Look the company up on the official FMCSA site.', checks: ['The company has active broker authority', 'The phone number is the same as on the FMCSA page. If not, call the number on that page', 'The email ends with the company’s own name, not a free email address', 'Stop if they ask you to use another carrier’s name, or the rate is far too good'], link: { label: 'Open the FMCSA page', href: 'https://safer.fmcsa.dot.gov/CompanySnapshot.aspx' }, who: 'Dispatcher', auto: (x) => x.load.call.broker.verified },
      { id: 'vet.authority', name: 'Broker’s MC and authority are active', description: 'On the official FMCSA page it must say “Broker” and “Active”. A carrier-only MC may not broker loads.', link: { label: 'Open the FMCSA page', href: 'https://safer.fmcsa.dot.gov/CompanySnapshot.aspx' }, who: 'Dispatcher', check: 'bc.broker_authority' },
      { id: 'vet.bond', name: 'Broker’s bond is on file', description: 'On the FMCSA Licensing and Insurance page the broker needs a bond or trust (form BMC-84 or BMC-85) of $75,000.', link: { label: 'Open Licensing and Insurance', href: 'https://li-public.fmcsa.dot.gov/' }, who: 'Dispatcher', check: 'vet.bond' },
      { id: 'vet.credit', name: 'Broker pays on time', description: 'Ask your factoring company or credit service for the credit score and days to pay. Also look at how they paid you before.', who: 'Dispatcher', check: 'bc.broker_credit' },
      { id: 'vet.terms', name: 'Payment terms are known', description: 'How many days until they pay, for example Net 30, and whether quick pay is offered.', who: 'Dispatcher', auto: (x) => (x.load.call.terms?.paymentTermsDays ?? null) !== null, tool: 'broker_vet' },
      { id: 'vet.warnings', name: 'No warnings about this broker', description: 'No reports of not paying, no pressure to hurry, no odd changes of phone, email or name.', who: 'Dispatcher' },
      { id: 'info.number', name: 'Write down the broker’s load number', description: 'Every call, email and invoice needs it.', who: 'Dispatcher', auto: (x) => filled(x.load.brokerLoadNumber), tool: 'details' },
      { id: 'info.addresses', name: 'Get the full pickup and delivery addresses', description: 'Street, city and state for every stop. “Near Chicago” is not enough.', who: 'Dispatcher', auto: (x) => x.load.call.stops.length >= 2 && x.load.call.stops.every((s) => filled(s.streetAddress) && filled(s.city) && filled(s.state)), tool: 'details' },
      { id: 'info.times', name: 'Get dates, times and appointment type', description: 'Date and time for every stop, and whether it is an appointment or first come, first served.', who: 'Dispatcher', auto: (x) => x.load.call.stops.length >= 2 && x.load.call.stops.every((s) => filled(s.date) && filled(s.startTime)), tool: 'details' },
      { id: 'info.freight', name: 'Get the commodity and the weight', description: 'Also pallets or pieces, size, and any special handling.', who: 'Dispatcher', auto: (x) => filled(x.load.call.freight.commodity) && x.load.call.freight.totalWeightLbs !== null, tool: 'details' },
      { id: 'info.fit', name: 'Check that the load fits the truck', description: 'Trailer type, inside size, weight, temperature, and any equipment they ask for.', checks: ['Trailer type and length', 'Weight is under what the truck can carry', 'Pallets and height fit inside', 'Temperature, straps, tarps or liftgate, if they ask for it', 'The truck can reach the pickup in time'], who: 'Dispatcher', check: 'found.fit' },
      { id: 'info.carrier_checked', name: 'Carrier’s authority is active', description: 'Look your own carrier up on the FMCSA page, at least once a month.', link: { label: 'Open the FMCSA page', href: 'https://safer.fmcsa.dot.gov/CompanySnapshot.aspx' }, who: 'Dispatcher', check: 'bc.authority_verified' },
      { id: 'info.miles', name: 'Get the empty and the loaded miles', description: 'Empty miles from the truck to the pickup, and loaded miles to the delivery. “Find the best route” fills them in.', who: 'Dispatcher', auto: milesKnown, tool: 'route_time' },
      { id: 'info.time_fit', name: 'Check there is enough time', description: 'The truck must reach the pickup and the delivery in time, with legal breaks and sleep.', who: 'Dispatcher', auto: (x) => (timeLeft(x.load) ?? -1) >= 0, tool: 'route_time' },
      { id: 'info.rate', name: 'Write down the rate and what it includes', description: 'Is it all in, or is fuel or anything else paid on top?', who: 'Dispatcher', auto: (x) => x.load.call.rate.brokerBaseRate !== null && x.load.call.rate.isAllIn !== 'unknown', tool: 'details' },
      { id: 'info.extras', name: 'Agree detention, layover, lumper and TONU', description: 'How much, after how many hours, and what proof they need. It must also be on the rate confirmation.', checks: ['Detention: how much per hour, after how many free hours', 'Layover: how much per day', 'Lumper: who pays it, and how you get it back', 'TONU: how much if they cancel after the truck was sent'], who: 'Dispatcher', auto: (x) => filled(x.load.call.accessorials.detention.amount) && filled(x.load.call.accessorials.detention.freeTimeHours), tool: 'details' },
      { id: 'rate.minimum', name: 'Rate is above the carrier’s minimum', description: 'Pay divided by all miles, also the empty ones, against the least this carrier accepts per mile.', who: 'Dispatcher', auto: (x) => { const min = x.load.call.rate.carrierMinTargetPerTotalMile; const now = perTotalMile(x); return min !== null && now !== null && now >= min; }, tool: 'rate_check' },
      { id: 'rate.lane', name: 'Compare with what this lane pays', description: 'Your own past loads on this lane, and what the load board shows today.', who: 'Dispatcher', tool: 'rate_check' },
      { id: 'rate.reload', name: 'Is there a next load near the delivery?', description: 'A good rate into an area with no freight can still lose money.', who: 'Dispatcher', auto: (x) => Boolean(x.load.plan?.reload), tool: 'rate_check' },
      { id: 'info.route', name: 'Pick the route', description: 'All ways for this truck, with tolls, traffic and ice. The best one is picked for you.', who: 'Dispatcher', auto: (x) => { const r = x.load.plan?.routes.find((y) => y.id === x.load.plan?.chosenRouteId); return Boolean(r && !r.facts?.limits.length); }, tool: 'route_time' },
      { id: 'info.weather', name: 'Check the weather on the route', description: 'Snow, ice, wind and alerts at the hour the truck is there.', who: 'Dispatcher', auto: (x) => Boolean(x.load.routePlan), tool: 'route_time' },
      { id: 'info.truck', name: 'Pick the carrier and the truck', description: 'The truck must be free for the whole trip.', who: 'Dispatcher', auto: (x) => Boolean(x.load.carrierId && x.load.truckId), tool: 'assign' },
      {
        id: 'info.sent_carrier', name: 'Send the load to the carrier', description: 'Route, stops, rate, extra pay and everything still unknown.', who: 'Dispatcher', check: 'carrier_ok.sent',
        message: { to: 'carrier', text: (x) => { const c = x.load.call; const p = stopOf(c, 'pickup'); const d = stopOf(c, 'delivery'); return `Load for you: ${city(x, 'pickup')} to ${city(x, 'delivery')}. Pickup ${p?.date || 'date unknown'} ${p?.startTime || ''}, delivery ${d?.date || 'date unknown'} ${d?.startTime || ''}. ${c.freight.commodity || 'Commodity unknown'}, ${c.freight.totalWeightLbs ? `${c.freight.totalWeightLbs.toLocaleString('en-US')} lbs` : 'weight unknown'}. Rate ${c.rate.brokerBaseRate === null ? 'unknown' : `$${c.rate.brokerBaseRate.toLocaleString('en-US')}`}, ${c.miles.loadedMiles ?? '?'} loaded miles. Do you want it? Please answer yes or no.`.replace(/ +/g, ' '); } },
      },
      { id: 'info.carrier_ok', name: 'Get the carrier’s OK', description: 'The carrier decides. Write down who said yes, how, and to what rate.', who: 'Carrier', auto: (x) => approvalState(x.load).state === 'approved', tool: 'deal' },
      { id: 'call.repeat', name: 'Repeat the terms to the broker', description: 'Read back the addresses, times, freight, rate and extra pay. Ask them to put all of it on the rate confirmation.', who: 'Dispatcher' },
      { id: 'call.booked', name: 'Book the load', description: 'Say yes to the broker, then press Book.', who: 'Dispatcher', auto: (x) => isBooked(x.load), tool: 'deal' },
    ],
  },
  {
    id: 2,
    title: 'Carrier packet',
    goal: 'The broker must have the carrier’s papers before they send the rate confirmation.',
    stop: 'Stop if the carrier’s insurance or authority is not valid, or the link did not come from the broker.',
    stages: ['broker_setup'],
    tools: ['packet'],
    tasks: [
      { id: 'packet.ask', name: 'Ask if the carrier is already set up with this broker', description: 'If yes, press “Broker approved it” here and this step is done.', applies: wantsPacket, who: 'Dispatcher', tool: 'packet', auto: (x) => packet(x) !== 'not_sent', message: toBroker((x) => `is ${x.load.carrierName || 'our carrier'} already set up with you? If not, please send me the carrier packet for ${ref(x)} today.`) },
      { id: 'packet.received', name: 'Receive the broker’s carrier packet', description: 'By email or through their online portal (such as RMIS, MyCarrierPackets or Highway). Open the link only if it really comes from the broker.', applies: wantsPacket, who: 'Broker', auto: (x) => packet(x) !== 'not_sent', doc: 'carrier_packet' },
      { id: 'packet.filled', name: 'Fill in the packet', description: 'Use the saved carrier details. Read the agreement: payment days, who pays claims, and the “no contact with the customer” rules.', checks: ['Payment days, and the quick pay fee if you want it', 'Who pays if freight is damaged', 'The rule about not contacting their customer'], applies: wantsPacket, who: 'Dispatcher', auto: (x) => packet(x) !== 'not_sent', tool: 'carrier' },
      { id: 'packet.docs', name: 'Attach the carrier’s documents', description: 'W-9, insurance certificate, MC authority, and the factoring notice (NOA) or a voided check.', checks: ['Insurance certificate, not expired', 'W-9, signed', 'MC authority letter', 'Factoring notice (NOA) or a voided check'], applies: wantsPacket, who: 'Dispatcher', auto: (x) => packet(x) === 'sent' || packet(x) === 'approved' || x.carrier?.status === 'Ready', tool: 'carrier' },
      { id: 'packet.coi', name: 'Insurance certificate in the broker’s name', description: 'Many brokers want to be named as certificate holder. Ask the insurance agent to send it straight to the broker.', applies: wantsPacket, who: 'Carrier', auto: (x) => packet(x) === 'approved' },
      { id: 'packet.signed', name: 'Get the agreement signed by the carrier', description: 'The owner signs, or someone the owner allowed in writing. You may only sign if your agreement with the carrier says so.', applies: wantsPacket, who: 'Carrier', auto: (x) => packet(x) === 'sent' || packet(x) === 'approved' },
      { id: 'packet.sent', name: 'Send the packet back', description: 'Email it or finish it in their portal. Then press “Packet sent”.', applies: wantsPacket, who: 'Dispatcher', auto: (x) => packet(x) === 'sent' || packet(x) === 'approved', tool: 'packet' },
      { id: 'packet.approved', name: 'Broker approves the carrier', description: 'Call if you hear nothing within an hour or two: the load can be gone.', applies: wantsPacket, who: 'Broker', auto: (x) => packet(x) === 'approved', tool: 'packet', message: toBroker((x) => `I sent back the carrier packet for ${x.load.carrierName || 'our carrier'}. Is the setup approved? We want to get ${ref(x)} confirmed.`) },
    ],
  },
  {
    id: 3,
    title: 'Rate confirmation',
    goal: 'This paper is the real deal, not the phone call. Check every line, then get it signed.',
    stop: 'Never send the truck without a signed rate confirmation, and never sign one with a mistake in it.',
    stages: ['rc_check'],
    tools: ['rc'],
    tasks: [
      { id: 'rc.request', name: 'Ask for the rate confirmation', description: 'Say the agreed rate and terms in the same message.', who: 'Dispatcher', auto: (x) => rcState(x.load).state !== 'not_received', message: toBroker((x) => `please send the rate confirmation for ${ref(x)}, ${city(x, 'pickup')} to ${city(x, 'delivery')}${x.load.call.rate.brokerBaseRate ? `, at $${x.load.call.rate.brokerBaseRate.toLocaleString('en-US')}` : ''}. Please include the detention, layover, lumper and TONU terms we agreed.`) },
      { id: 'rc.received', name: 'Receive the rate confirmation', description: 'Save the file under Documents and enter the date it came in.', who: 'Broker', auto: (x) => rcState(x.load).state !== 'not_received', tool: 'rc', doc: 'rate_confirmation' },
      { id: 'rc.review', name: 'Check every item against what was agreed', description: 'Carrier name and MC, rate, addresses, times, weight, trailer, commodity, reference numbers and extra pay.', checks: ['Carrier name and MC', 'Rate, and what it includes', 'Pickup and delivery: address, date, time', 'Weight, commodity and trailer type', 'Load number and reference numbers', 'Detention, layover, lumper and TONU', 'The broker’s name is the same company you checked'], who: 'Dispatcher', auto: (x) => rcState(x.load).state === 'ok', tool: 'rc' },
      { id: 'rc.fix', name: 'Get mistakes corrected', description: 'Ask for a new rate confirmation. Do not sign a wrong one, and do not just write on it.', who: 'Broker', applies: (x) => Boolean(x.load.rcCheck?.correctionRequestedAt) || rcState(x.load).state === 'wrong' || rcState(x.load).state === 'stale', auto: (x) => rcState(x.load).state === 'ok', tool: 'rc' },
      { id: 'rc.small_print', name: 'Read the small print', description: 'Fines for late arrival or missed tracking, how fast the POD must be sent, and rules like “driver must call when empty”. Tell the driver about them.', checks: ['Fines for being late or for missing tracking', 'How fast they want the POD', 'Who the driver must call, and when', 'Where to send the invoice'], who: 'Dispatcher' },
      { id: 'rc.available', name: 'Broker confirms the load is still open', description: 'Ask right before signing.', who: 'Broker', check: 'rc.available' },
      { id: 'rc.signed', name: 'Get it signed', description: 'Signed by the carrier, or by someone the carrier allowed in writing. The app never signs for you.', who: 'Carrier', check: 'rc.signed' },
      { id: 'rc.sent_back', name: 'Send the signed copy to the broker', description: 'The load is not fully confirmed until they have it.', who: 'Dispatcher', check: 'rc.sent_back', message: toBroker((x) => `attached is the signed rate confirmation for ${ref(x)}. Please confirm that we are booked.`) },
      { id: 'rc.stored', name: 'Save the signed copy', description: 'Upload it as “Rate confirmation, signed copy”. You need it for the invoice and for any dispute.', who: 'Dispatcher', auto: (x) => hasDoc(x, 'rate_confirmation_signed'), tool: 'documents', doc: 'rate_confirmation_signed' },
    ],
  },
  {
    id: 4,
    title: 'Tell the carrier and driver',
    goal: 'The driver gets everything in writing and confirms it.',
    stop: 'Do not send the driver without a pickup number and enough legal driving hours.',
    stages: ['booked', 'driver_sheet_sent'],
    tools: ['assign', 'sheet', 'gps_check', 'hours'],
    tasks: [
      { id: 'tell.carrier', name: 'Tell the carrier it is booked', description: 'A short call or message, so the truck is not promised to anyone else.', who: 'Dispatcher', message: { to: 'carrier', text: (x) => `${ref(x).replace(/^l/, 'L').replace(/^o/, 'O')} is booked: ${city(x, 'pickup')} to ${city(x, 'delivery')}. The rate confirmation is signed. I will send the driver all the details now.` } },
      { id: 'tell.driver', name: 'Pick the driver', description: 'Name and phone number, so the broker and the driver can reach each other.', who: 'Dispatcher', auto: (x) => Boolean(x.load.driverId), tool: 'assign' },
      { id: 'tell.pu_number', name: 'Get the pickup number', description: 'Without it many shippers will not load the truck. Get the delivery number too.', who: 'Broker', check: 'sheet.pu_number', due: (x) => before(appointment(x, 'pickup', 'start'), 12), message: toBroker((x) => `please send me the pickup number and the delivery number for ${ref(x)}.`) },
      { id: 'tell.sheet', name: 'Send the driver the dispatch sheet', description: 'Pickup and delivery address, appointment times, commodity, weight, special instructions and contacts.', checks: ['Addresses and appointment times', 'Pickup and delivery numbers', 'Commodity, weight and pallets', 'Special rules: PPE, seal, temperature, check-in', 'Who to call if something goes wrong'], who: 'Dispatcher', auto: (x) => x.sheet === 'sent' || x.sheet === 'acknowledged', tool: 'sheet' },
      { id: 'tell.ack', name: 'Driver confirms they have all the information', description: 'Ask the driver to repeat the pickup address and time.', checks: ['Driver repeats the pickup address and time', 'Driver has the pickup number', 'Driver knows when you will call'], who: 'Driver', auto: (x) => x.sheet === 'acknowledged', due: (x) => before(appointment(x, 'pickup', 'start'), 6), tool: 'sheet' },
      {
        id: 'tell.gps', name: 'Driver checks the route on the truck GPS', description: 'The driver puts the stops in their own truck GPS and tells you if it shows the same roads. When you change the route, ask again.', checks: ['Same main roads', 'No low bridge or no-truck road', 'Driver knows the steep downhills'], who: 'Driver', tool: 'gps_check',
        // Once the truck is loaded and rolling, an old load is not asked for it any more.
        applies: (x) => routeCheckState(x.load) !== 'no_route' && (Boolean(x.load.routeCheck) || !hasStatus(x.load, 'loaded')), auto: (x) => routeCheckState(x.load) === 'ok', due: (x) => before(appointment(x, 'pickup', 'start'), 6),
        message: toDriver((x) => `for ${ref(x)} please put the stops in your truck GPS and check the route: ${chosenRoute(x.load)?.name ?? ''}. Does it show the same roads, with no low bridge or no-truck road? If it shows another way, tell me before you drive.`),
      },
      { id: 'tell.hours', name: 'Check the driver’s hours', description: 'Read from the driver’s ELD. If the trip does not fit, ask the broker to move the appointment. Never ask the driver to drive longer.', who: 'Carrier', check: 'sheet.hos', tool: 'hours' },
      { id: 'tell.trailer', name: 'Trailer clean and ready', description: 'Empty, swept, dry, no smell, no holes. Straps or load bars on board.', who: 'Driver' },
      { id: 'tell.reefer', name: 'Reefer washed, fuelled and pre-cooled', description: 'Set to the temperature on the rate confirmation before arriving. Keep the washout receipt.', who: 'Driver', applies: isReefer },
      { id: 'tell.broker_driver', name: 'Send the broker the driver and truck details', description: 'Driver’s name and phone, truck number, trailer number.', who: 'Dispatcher', message: toBroker((x) => `for ${ref(x)}: driver ${x.driverName || '[name]'}, phone [phone], truck [number], trailer [number].`) },
      { id: 'tell.tracking', name: 'Agree how the load is tracked', description: 'Tracking app or check calls, how often, and who gets the updates.', who: 'Dispatcher', check: 'sheet.tracking' },
      { id: 'tell.app', name: 'Driver accepts the tracking app', description: 'The link works, location is on, and the broker sees the truck.', who: 'Driver', applies: (x) => x.load.call.tracking.appRequired !== 'no', optional: true, message: toDriver((x) => `please accept the tracking link for ${ref(x)} and keep your location on until you are empty.`) },
      { id: 'tell.advance', name: 'Fuel or cash advance', description: 'Only if the driver needs one and the broker or factoring company offers it. Ask what the fee is.', who: 'Carrier', optional: true },
    ],
  },
  {
    id: 5,
    title: 'Going to pickup',
    goal: 'Get the truck to the shipper on time, and keep the broker informed.',
    stop: 'If the freight is not what was agreed, the driver does not load. Call the broker first.',
    stages: ['going_to_pickup'],
    tools: ['tracking', 'hours'],
    tasks: [
      { id: 'pre.left', name: 'Driver is on the way to pickup', description: 'Press “Going to pickup” with the place and the arrival time.', who: 'Driver', auto: (x) => hasStatus(x.load, 'going_to_pickup') || hasStatus(x.load, 'at_pickup'), due: (x) => { const at = appointment(x, 'pickup', 'start'); const miles = x.load.call.miles.deadheadToPickup; return at === null ? null : at - (((miles ?? 0) / 45) * 60 + 60) * MIN; }, tool: 'tracking', message: toDriver((x) => `are you rolling to ${city(x, 'pickup')}? Where are you now and when do you get there?`) },
      { id: 'pre.roads', name: 'Check weather and roads to the pickup', description: 'On the day itself: forecasts and closures change.', who: 'Dispatcher', optional: true, tool: 'route' },
      { id: 'pre.eta', name: 'Send the broker the arrival time', description: 'Before they have to ask.', who: 'Dispatcher', due: (x) => before(appointment(x, 'pickup', 'start'), 1), message: toBroker((x) => `the driver for ${ref(x)} is on the way to ${city(x, 'pickup')}.${latest(x)?.location ? ` Now near ${latest(x)!.location}.` : ''} Arrival time: ${latest(x)?.eta || '[time]'}.`) },
      { id: 'pre.near', name: '15 minutes before pickup: tell the broker', description: 'Ask the driver to call you when they are 15 minutes away. Then tell the broker the truck is about to arrive.', who: 'Dispatcher', due: (x) => before(appointment(x, 'pickup', 'start'), 0.25), message: toBroker((x) => `the driver for ${ref(x)} is about 15 minutes from the pickup in ${city(x, 'pickup')}.`) },
      { id: 'pre.late', name: 'If late: tell the broker at once', description: 'Give the new time and ask if the shipper will still load. Ask for it in writing. Skip this if the driver is on time.', who: 'Dispatcher', optional: true, message: toBroker((x) => `the driver for ${ref(x)} is running late because of [reason]. New arrival time at ${city(x, 'pickup')}: [time]. Can the shipper still load, or do we need a new appointment?`) },
      { id: 'pre.arrived', name: 'Driver arrived at pickup', description: 'Note the real time. Detention is counted from here.', who: 'Driver', auto: (x) => hasStatus(x.load, 'at_pickup') || hasStatus(x.load, 'loaded'), due: (x) => appointment(x, 'pickup', 'end'), tool: 'tracking' },
      { id: 'pre.checkin', name: 'Driver checked in and got a door', description: 'Ask for a check-in time on paper or a photo of the gate. It proves detention.', checks: ['Driver gives the pickup number at the gate', 'Arrival time is written on paper, or in a photo', 'Driver tells you the door number'], who: 'Driver', optional: true },
      { id: 'pre.told_arrived', name: 'Tell the broker the driver arrived', description: 'With the time.', who: 'Dispatcher', due: (x) => after(statusAt(x, 'at_pickup'), 30), applies: (x) => hasStatus(x.load, 'at_pickup'), message: toBroker((x) => `the driver for ${ref(x)} checked in at ${city(x, 'pickup')} at ${times(x, 'pickup')?.arrivedAt ? new Date(times(x, 'pickup')!.arrivedAt!).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '[time]'}.`) },
      { id: 'pre.detention', name: 'Warn the broker before free time ends', description: 'Most brokers only pay detention if you told them before the free hours were over.', who: 'Dispatcher', applies: (x) => Boolean(times(x, 'pickup')?.arrivedAt), auto: (x) => leftInTime(x, 'pickup'), due: (x) => detentionDue(x, 'pickup'), message: toBroker((x) => `the driver for ${ref(x)} is still waiting at the shipper. The free time is almost over, so detention starts soon. Please note it and confirm by email.`) },
      { id: 'pre.loaded', name: 'Loading finished', description: 'Press “Loaded”.', who: 'Driver', auto: (x) => hasStatus(x.load, 'loaded'), tool: 'tracking' },
    ],
  },
  {
    id: 6,
    title: 'After pickup',
    goal: 'Make sure the right freight is on the truck, with proof.',
    stop: 'If the BOL is wrong or the truck is too heavy, it does not leave. Call the broker first.',
    stages: ['loaded'],
    tools: ['tracking'],
    tasks: [
      { id: 'post.bol', name: 'Get a photo of the BOL', description: 'All pages, readable, signed by the shipper. Upload the photo here and enter the numbers.', who: 'Driver', auto: (x) => bolComplete(x.load.tracking?.bol ?? null) && hasDoc(x, 'bol'), due: (x) => after(statusAt(x, 'loaded'), 60), tool: 'bol', doc: 'bol', message: toDriver((x) => `please send a clear photo of every page of the BOL for ${ref(x)}, plus the seal number.`) },
      { id: 'post.match', name: 'Check the BOL against the load', description: 'Pieces, pallets, weight, delivery address and reference numbers. If something differs, stop and call the broker before the truck leaves.', checks: ['Delivery address is the same as on the rate confirmation', 'Pieces or pallets are what was really loaded', 'Weight is what was agreed', 'Load number or PO number is right', 'The shipper signed it'], who: 'Dispatcher', auto: (x) => bolComplete(x.load.tracking?.bol ?? null) && (bolProblems(x.load.tracking?.bol ?? null, x.load.call).length === 0 || Boolean(x.freightProblemResolved)), tool: 'bol' },
      { id: 'post.seal', name: 'Write down the seal number', description: 'And check that it is on the BOL. A broken or wrong seal can mean a refused load.', who: 'Driver', auto: (x) => Boolean(x.load.tracking?.bol && (x.load.tracking.bol.noSeal || x.load.tracking.bol.sealNumber.trim())), tool: 'bol' },
      { id: 'post.photos', name: 'Photos of the freight and the seal', description: 'Before the doors close. The best proof if damage is claimed later.', who: 'Driver', optional: true, doc: 'photo' },
      { id: 'post.weight', name: 'Scale the truck if it is heavy', description: 'Check the axle weights at a truck stop close to the shipper. If it is over, go back to have it fixed.', who: 'Driver', applies: (x) => (x.load.call.freight.totalWeightLbs ?? 0) >= 34000 },
      { id: 'post.reefer', name: 'Temperature matches the BOL', description: 'Set point, mode (continuous or start-stop) and the product temperature when it was loaded.', who: 'Driver', applies: isReefer },
      { id: 'post.departed', name: 'Write down the time the truck left', description: 'In and out times, also on the BOL if the shipper writes them.', who: 'Driver', auto: (x) => Boolean(times(x, 'pickup')?.departedAt), tool: 'tracking' },
      { id: 'post.broker', name: 'Tell the broker it is loaded', description: 'Send the BOL, the departure time and the delivery arrival time.', who: 'Dispatcher', due: (x) => after(statusAt(x, 'loaded'), 60), message: toBroker((x) => `${ref(x)} is loaded and left ${city(x, 'pickup')}. The BOL is attached. Expected at ${city(x, 'delivery')}: ${latest(x)?.eta || '[time]'}.`) },
      { id: 'post.detention', name: 'Ask for detention if the driver waited too long', description: 'Send the in and out times now. Many brokers refuse it after 24 hours.', who: 'Dispatcher', applies: (x) => Boolean(times(x, 'pickup')?.departedAt) && Number.isFinite(freeHours(x)) && !leftInTime(x, 'pickup'), due: (x) => { const t = times(x, 'pickup')?.departedAt; return t ? Date.parse(t) + 12 * HOUR : null; }, tool: 'problems' },
    ],
  },
  {
    id: 7,
    title: 'In transit',
    goal: 'Know where the truck is, and tell the broker before they ask.',
    stop: 'Never ask the driver to drive past their legal hours. Move the appointment instead.',
    stages: ['in_transit'],
    tools: ['tracking', 'hours'],
    tasks: [
      { id: 'go.rolling', name: 'Driver is rolling to the delivery', description: 'Press “In transit” with the place and the arrival time.', who: 'Driver', auto: (x) => hasStatus(x.load, 'in_transit') || hasStatus(x.load, 'at_delivery'), tool: 'tracking' },
      { id: 'go.calls', name: 'Check calls on time', description: 'Place, arrival time, hours left, any problem. The next one is due at the time shown.', checks: ['Where is the truck now?', 'What time will it arrive?', 'How many driving hours are left?', 'Any problem with the truck or the freight?'], who: 'Dispatcher', auto: (x) => hasStatus(x.load, 'at_delivery'), due: (x) => { const c = checkCallStatus(x.load, new Date(x.now)); return c.state === 'not_needed' ? null : Date.parse(c.dueAt); }, tool: 'tracking', message: toDriver(() => 'check call: where are you now, what time do you expect to arrive, how many driving hours do you have left, and is everything OK?') },
      { id: 'go.broker', name: 'Keep the broker updated', description: 'After each check call, before they ask.', who: 'Dispatcher', check: 'transit.updates', message: toBroker((x) => `update on ${ref(x)}: the truck is near ${latest(x)?.location || '[place]'}. Expected at ${city(x, 'delivery')}: ${latest(x)?.eta || '[time]'}.`) },
      { id: 'go.hours', name: 'Watch the driver’s hours and rest', description: 'Ask what the ELD shows. A GPS location alone does not prove legal hours. If the hours do not fit, move the appointment.', who: 'Dispatcher', auto: (x) => Boolean(x.load.hos && x.now - Date.parse(x.load.hos.at) < 24 * HOUR) || hasStatus(x.load, 'at_delivery'), tool: 'hours' },
      { id: 'go.weather', name: 'Check weather alerts and closures', description: 'Look at the route again each morning of the trip.', who: 'Dispatcher', tool: 'route' },
      { id: 'go.reefer', name: 'Check the reefer temperature', description: 'At every check call. Write down the number the driver reads.', who: 'Driver', applies: isReefer },
      { id: 'go.parking', name: 'Plan where the driver sleeps', description: 'Truck stops fill up early in the evening. Agree on a place and a second choice.', who: 'Driver', applies: (x) => (x.load.call.miles.loadedMiles ?? 0) > 450, optional: true, tool: 'route' },
      { id: 'go.delivery_info', name: 'Confirm the delivery details', description: 'Address, appointment, delivery number, gate rules, and who pays a lumper.', checks: ['Address and appointment time', 'Delivery number', 'Where to check in', 'Who pays the lumper'], who: 'Dispatcher', due: (x) => before(appointment(x, 'delivery', 'start'), 12) },
      { id: 'go.delay', name: 'If delayed: tell the broker and get a new time', description: 'Say the reason and a time you can keep. Get the new appointment in writing. Skip this if on time.', who: 'Dispatcher', optional: true, tool: 'problems', message: toBroker((x) => `${ref(x)} is delayed because of [reason]. The truck is near ${latest(x)?.location || '[place]'}. New arrival time: [time]. Can you move the delivery appointment?`) },
      { id: 'go.next_load', name: 'Start looking for the next load', description: 'Ask the carrier where the truck should go after this delivery.', who: 'Dispatcher', optional: true },
    ],
  },
  {
    id: 8,
    title: 'Delivery',
    goal: 'Deliver on time and get the signed POD. Without it nobody pays.',
    stop: 'If the receiver refuses freight or finds damage, the driver waits there and you call the broker.',
    stages: ['delivered'],
    tools: ['tracking'],
    tasks: [
      { id: 'del.arrived', name: 'Driver arrived at delivery', description: 'Note the real time. Detention is counted from here.', who: 'Driver', auto: (x) => hasStatus(x.load, 'at_delivery') || hasStatus(x.load, 'delivered'), due: (x) => appointment(x, 'delivery', 'end'), tool: 'tracking' },
      { id: 'del.told_arrived', name: 'Tell the broker the driver arrived', description: 'With the time.', who: 'Dispatcher', applies: (x) => hasStatus(x.load, 'at_delivery'), due: (x) => after(statusAt(x, 'at_delivery'), 30), message: toBroker((x) => `the driver for ${ref(x)} checked in at ${city(x, 'delivery')}.`) },
      { id: 'del.lumper', name: 'Lumper: pay it and keep the receipt', description: 'Get the broker’s OK or a payment code before paying.', who: 'Driver', applies: lumperPossible, optional: true, doc: 'lumper_receipt' },
      { id: 'del.detention', name: 'Warn the broker before free time ends', description: 'Same as at pickup: tell them before the free hours are over.', who: 'Dispatcher', applies: (x) => Boolean(times(x, 'delivery')?.arrivedAt), auto: (x) => leftInTime(x, 'delivery'), due: (x) => detentionDue(x, 'delivery'), message: toBroker((x) => `the driver for ${ref(x)} is still being unloaded. The free time is almost over, so detention starts soon. Please note it and confirm by email.`) },
      { id: 'del.unloaded', name: 'Unloading finished and truck left', description: 'Press “Delivered”. This also saves the departure time.', who: 'Driver', auto: (x) => hasStatus(x.load, 'delivered'), tool: 'tracking' },
      { id: 'del.pod', name: 'Get the signed POD from the driver', description: 'Before the driver leaves: signed, dated, name printed, all pages. Upload it.', checks: ['The receiver signed it and printed their name', 'Date, and the in and out times', 'Every page is there and easy to read', 'Nothing is written about shortage or damage'], who: 'Driver', auto: (x) => hasDoc(x, 'pod'), due: (x) => after(statusAt(x, 'delivered'), 60), tool: 'documents', doc: 'pod', message: toDriver((x) => `please send a clear photo of every page of the signed POD for ${ref(x)} before you leave.`) },
      { id: 'del.exceptions', name: 'Check the POD for shortage or damage notes', description: 'If the receiver wrote anything, take photos and tell the broker the same day.', who: 'Dispatcher', check: 'delivered.exceptions', tool: 'problems' },
      { id: 'del.broker', name: 'Tell the broker it is delivered', description: 'Send the POD and the delivery time.', who: 'Dispatcher', due: (x) => after(statusAt(x, 'delivered'), 60), message: toBroker((x) => `${ref(x)} is delivered at ${city(x, 'delivery')}. The signed POD is attached. Please confirm that you have everything.`) },
      { id: 'del.tracking_off', name: 'Driver turns the tracking app off', description: 'Only after the broker sees the load as delivered.', who: 'Driver', optional: true },
    ],
  },
  {
    id: 9,
    title: 'Documents and payment',
    goal: 'Send the papers the same day, then follow up until the money is in.',
    stop: 'Do not close the load until it is paid in full.',
    stages: ['invoiced', 'paid'],
    tools: ['invoice'],
    tasks: [
      { id: 'pay.who', name: 'Who pays the carrier?', description: 'A factoring company (it pays now and collects from the broker), or the broker directly.', who: 'Carrier', auto: (x) => Boolean(x.payTo), tool: 'pay_to' },
      { id: 'pay.factor', name: 'Get the factoring company’s details', description: 'Name, contact, where to send invoices, and how the “pay to” must read on the invoice.', who: 'Carrier', applies: factoring, tool: 'pay_to' },
      { id: 'pay.bank', name: 'Give the broker the payment details', description: 'The voided check goes to the broker by their secure setup form. Never type bank numbers in this app.', who: 'Carrier', applies: (x) => x.payTo === 'direct', tool: 'pay_to' },
      { id: 'pay.files', name: 'Put the papers together', description: 'Signed rate confirmation, BOL and signed POD. Missing or unreadable papers stop the payment.', checks: ['Signed rate confirmation', 'BOL', 'Signed POD', 'Receipts: lumper, scale, detention times'], who: 'Dispatcher', auto: (x) => hasDoc(x, 'pod') && hasDoc(x, 'bol') && (hasDoc(x, 'rate_confirmation_signed') || hasDoc(x, 'rate_confirmation')), tool: 'documents' },
      { id: 'pay.lumper', name: 'Add the lumper receipt', description: 'No receipt, no money back.', who: 'Dispatcher', applies: (x) => x.load.call.lumper.expected === 'yes', auto: (x) => hasDoc(x, 'lumper_receipt'), tool: 'documents', doc: 'lumper_receipt' },
      { id: 'pay.extras', name: 'Get extra charges approved in writing', description: 'Detention, layover, lumper: ask for a new rate confirmation that shows them, before you send the invoice.', who: 'Broker', optional: true, message: toBroker((x) => `please send a revised rate confirmation for ${ref(x)} that includes [detention / layover / lumper] of $[amount], so we can invoice it.`) },
      { id: 'pay.invoice', name: 'Make the invoice', description: 'From the carrier, with the broker’s load number and the right “pay to” (the factoring company if there is one).', who: 'Dispatcher', auto: (x) => Boolean(x.invoice), tool: 'invoice' },
      { id: 'pay.sent', name: 'Send the POD and the invoice', description: 'To the billing address or portal on the rate confirmation, or to the factoring company.', checks: ['The load number is on the invoice', 'The amount is the same as on the rate confirmation', 'It goes to the billing email on the rate confirmation', 'The papers are attached'], who: 'Dispatcher', auto: (x) => Boolean(x.invoice && x.invoice.state !== 'draft'), due: (x) => after(statusAt(x, 'delivered'), 24 * 60), tool: 'invoice' },
      { id: 'pay.noa', name: 'Send the notice of assignment (NOA)', description: 'A letter from the factoring company that tells the broker to pay the factoring company, not the carrier. Once per broker.', who: 'Dispatcher', applies: factoring, message: toBroker((x) => `attached is the notice of assignment for ${x.load.carrierName || 'our carrier'}. Please pay the invoice for ${ref(x)} to the factoring company, and confirm that your records are updated.`) },
      { id: 'pay.noa_ok', name: 'Broker updated who to pay', description: 'Get it in writing, or the money can go to the wrong place.', who: 'Broker', applies: factoring },
      { id: 'pay.received', name: 'Ask if the paperwork is complete', description: 'A day or two later. Ask for the date they will pay.', who: 'Dispatcher', auto: (x) => x.invoice?.state === 'paid', applies: (x) => Boolean(x.invoice && x.invoice.state !== 'draft'), message: toBroker((x) => `did your billing team get the invoice and the POD for ${ref(x)}? Is anything missing, and which date will it be paid?`) },
      { id: 'pay.due', name: 'Know the payment date', description: 'Enter the due date on the invoice.', who: 'Dispatcher', auto: (x) => Boolean(x.invoice?.dueDate), tool: 'invoice' },
      { id: 'pay.paid', name: 'Payment received in full', description: 'Record it with the check or remittance number.', who: 'Broker', auto: (x) => x.invoice?.state === 'paid', due: (x) => (x.invoice?.dueDate ? Date.parse(`${x.invoice.dueDate}T23:59:59Z`) : null), tool: 'invoice' },
      { id: 'pay.match', name: 'Money matches the invoice', description: 'Compare what arrived with the invoice, less any factoring or quick pay fee. The carrier must see it in the account.', who: 'Carrier' },
      { id: 'pay.short', name: 'Ask why the payment is short', description: 'Get the reason in writing and the missing amount paid, or agree on it.', who: 'Dispatcher', applies: (x) => x.invoice?.state === 'short_paid' || x.invoice?.state === 'partly_paid', tool: 'invoice' },
      { id: 'pay.fee', name: 'Bill your own dispatch fee', description: 'To the carrier, as written in your agreement with them.', who: 'Dispatcher', optional: true },
      { id: 'pay.record', name: 'Write down how it ended', description: 'Final amount, fees taken off, extra charges and any problem, so the next load goes better.', who: 'Dispatcher' },
      { id: 'pay.closed', name: 'Close the load', description: 'Everything paid and all papers saved. Move the load to “Paid / Closed”.', who: 'Dispatcher', auto: (x) => x.load.stage === 'paid' },
    ],
  },
];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  not_started: 'Not started',
  pending: 'Pending',
  in_progress: 'In progress',
  waiting_broker: 'Waiting for broker',
  waiting_driver: 'Waiting for driver',
  completed: 'Completed',
  delayed: 'Delayed',
  attention: 'Attention required',
  not_needed: 'Not needed',
};

export interface TaskView {
  id: string;
  step: number;
  name: string;
  description: string;
  checks: string[];
  link: { label: string; href: string } | null;
  status: TaskStatus;
  done: boolean;
  optional: boolean;
  person: string;
  /** The app sees by itself that this is done, from the saved records. */
  auto: boolean;
  check: string | null;
  mark: TaskMark | null;
  doneAt: string | null;
  doneBy: string;
  dueAt: number | null;
  tool: Tool | null;
  doc: DocType | null;
  message: { to: 'broker' | 'driver' | 'carrier'; text: string } | null;
}

export interface StepView {
  id: number;
  title: string;
  goal: string;
  stop: string;
  tools: Tool[];
  tasks: TaskView[];
  done: number;
  total: number;
  state: 'done' | 'now' | 'later' | 'missing';
}

export interface Workflow {
  steps: StepView[];
  /** 1 to 9. */
  current: number;
  /** Past its time, not done. */
  delayed: TaskView[];
  /** Skipped in an earlier step, or marked as needing attention. */
  missing: TaskView[];
  /** To do now, in this step. */
  now: TaskView[];
  /** The first tasks of the next step. */
  next: TaskView[];
  done: number;
  total: number;
}

export function emptyTaskMark(): TaskMark {
  return { status: null, person: '', notes: '', dueAt: null, doneAt: null, doneBy: '' };
}

/** Filled in by the app, ticked by a person, or marked as not needed. */
function taskState(x: WorkflowContext, t: TaskRule) {
  const mark = x.load.tasks?.[t.id] ?? null;
  const tick = t.check ? x.load.checks[t.check] : undefined;
  const auto = t.auto?.(x) ?? false;
  // Every task can also be ticked by hand. The booking and closing locks read the records
  // themselves (loadStages, bookingGuard), so a tick here never opens them.
  const ticked = Boolean(tick) || mark?.status === 'completed';
  return { mark, tick, auto, completed: auto || ticked, done: auto || ticked || mark?.status === 'not_needed' };
}

function currentStep(x: WorkflowContext): number {
  const stage = workStage(x.load);
  const step = WORKFLOW.find((s) => s.stages.includes(stage)) ?? WORKFLOW[0];
  // These two stages also cover the start of the next step: once everything here is done,
  // go on to the trip to the pickup, or to the papers and the invoice.
  if ((stage === 'driver_sheet_sent' || stage === 'delivered') && step.tasks.every((t) => t.optional || (t.applies && !t.applies(x)) || taskState(x, t).done)) return step.id + 1;
  return step.id;
}

export function getWorkflow(x: WorkflowContext): Workflow {
  const current = currentStep(x);
  const stopped = ['cancelled', 'carrier_rejected', 'tonu'].includes(x.load.stage);
  const closed = x.load.stage === 'paid';

  const steps = WORKFLOW.map<StepView>((s) => {
    const tasks = s.tasks
      .filter((t) => !t.applies || t.applies(x))
      .map<TaskView>((t) => {
        const { mark, tick, auto, completed, done } = taskState(x, t);
        const dueAt = mark?.dueAt ? Date.parse(mark.dueAt) : (t.due?.(x) ?? null);
        let status: TaskStatus;
        if (completed) status = 'completed';
        else if (mark?.status === 'not_needed') status = 'not_needed';
        else if (!stopped && !closed && !t.optional && s.id <= current + 1 && dueAt !== null && dueAt < x.now) status = 'delayed';
        else if (mark?.status && mark.status !== 'completed') status = mark.status;
        else if (s.id < current) status = t.optional || closed ? 'not_started' : 'attention';
        else if (s.id === current) status = 'pending';
        else status = 'not_started';
        return {
          id: t.id,
          step: s.id,
          name: t.name,
          description: t.description,
          checks: t.checks ?? [],
          link: t.link ?? null,
          status,
          done,
          optional: Boolean(t.optional),
          person: mark?.person || (t.who === 'Driver' && x.driverName ? `Driver (${x.driverName})` : t.who),
          auto,
          check: t.check ?? null,
          mark,
          doneAt: tick?.at ?? (mark?.status === 'completed' ? mark.doneAt : null),
          doneBy: tick?.by ?? (mark?.status === 'completed' ? mark.doneBy : ''),
          dueAt: done ? null : dueAt,
          tool: t.tool ?? null,
          doc: t.doc ?? null,
          message: t.message ? { to: t.message.to, text: t.message.text(x) } : null,
        };
      });
    const counted = tasks.filter((t) => !t.optional);
    const done = counted.filter((t) => t.done).length;
    const state = done === counted.length ? 'done' : s.id === current ? 'now' : s.id < current ? 'missing' : 'later';
    return { id: s.id, title: s.title, goal: s.goal, stop: s.stop, tools: s.tools, tasks, done, total: counted.length, state };
  });

  const all = steps.flatMap((s) => s.tasks);
  const open = stopped || closed ? [] : all.filter((t) => !t.done);
  return {
    steps,
    current,
    delayed: open.filter((t) => t.status === 'delayed').sort((a, b) => a.dueAt! - b.dueAt!),
    missing: open.filter((t) => t.status === 'attention' && !t.optional),
    now: open.filter((t) => t.step === current && !t.optional && t.status !== 'delayed' && t.status !== 'attention'),
    next: open.filter((t) => t.step === current + 1 && !t.optional && t.status !== 'delayed').slice(0, 3),
    done: steps.reduce((n, s) => n + s.done, 0),
    total: steps.reduce((n, s) => n + s.total, 0),
  };
}

/** The readable name of a task, for the activity list. */
export const taskName = (id: string): string => WORKFLOW.flatMap((s) => s.tasks).find((t) => t.id === id)?.name ?? id;

/** The step a stage belongs to, for lists: "Step 3 of 9". */
export const stepOfStage = (load: Pick<LoadFields, 'stage' | 'stageBeforeException'>): StepRule =>
  WORKFLOW.find((s) => s.stages.includes(workStage(load))) ?? WORKFLOW[0];
