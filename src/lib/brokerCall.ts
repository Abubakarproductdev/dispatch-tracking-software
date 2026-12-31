/** The broker call: what to tell, what to ask, and numbers that help with the rate. Pure. */
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import { profitOf } from '@/lib/filters/profit';
import type { FilterInput } from '@/lib/filters/types';
import { marketFacts } from '@/lib/filters/market';
import { setAnswer, setCall, setFlow, type LoadEdit } from '@/lib/loadEdit';
import { cityOf, firstPickup, lastDelivery, loadName, milesOf } from '@/lib/loads';
import { truckText } from '@/lib/carrierSummary';
import { historyFromLoad, marketHistory, type RateStats } from '@/lib/market';
import { demand, isOld, rateFor, sourceText } from '@/lib/marketRates';
import type { Carrier } from '@/types/carrier';
import type { Driver, Truck } from '@/types/fleet';
import type { YesNoUnknown } from '@/types/load';
import type { LoadFields, LoadRecord } from '@/types/loadRecord';

// ---------------------------------------------------------------------------
// Tell the broker
// ---------------------------------------------------------------------------

export interface Fact { label: string; text: string }
/** Empty text = unknown. */
export function tellBroker(load: LoadRecord, carrier: Carrier | null, truck: Truck | null, driver: Driver | null): Fact[] {
  const free = truck?.availability?.availableAt;
  const gear = truck ? Object.keys(truck.gear).filter((g) => truck.gear[g] === 'yes') : [];
  const empty = milesOf(load).empty;
  return [
    { label: 'Load', text: loadName(load) },
    { label: 'Company', text: carrier?.companyName.trim() ?? '' },
    { label: 'MC number', text: carrier?.mcNumber.trim() ?? '' },
    { label: 'DOT number', text: carrier?.dotNumber.trim() ?? '' },
    { label: 'Truck', text: truck ? truckText(truck) : '' },
    { label: 'On board', text: gear.join(', ') },
    { label: 'Truck is in', text: load.call.miles.currentTruckLocation.trim() || truck?.availability?.location.trim() || '' },
    { label: 'Empty miles', text: empty === null ? '' : `${empty} to the pickup` },
    { label: 'Ready', text: free ? new Date(free).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '' },
    { label: 'Driver', text: [driver?.name.trim(), driver?.phone.trim()].filter(Boolean).join(', ') },
  ];
}

// ---------------------------------------------------------------------------
// Ask the broker
// ---------------------------------------------------------------------------

type Base = { label: string; unit?: string; placeholder?: string };
export type AskField =
  | (Base & { kind: 'text'; get: (l: LoadFields) => string; set: (v: string) => LoadEdit })
  | (Base & { kind: 'number'; below0?: boolean; get: (l: LoadFields) => number | null; set: (v: number | null) => LoadEdit })
  | (Base & { kind: 'yesno'; get: (l: LoadFields) => YesNoUnknown; set: (v: YesNoUnknown) => LoadEdit })
  | (Base & { kind: 'truck'; get: (l: LoadFields) => string; set: (v: string) => LoadEdit });

export interface Question {
  id: string;
  group: 'The load' | 'Loading' | 'Money' | 'The broker';
  question: string;
  fields: AskField[];
  show?: (l: LoadFields, truck: Truck | null, carrier: Carrier | null) => boolean;
}

const yes = (v: string | undefined): YesNoUnknown => (v === 'yes' || v === 'no' ? v : 'unknown');
const answer = (key: string, label: string, placeholder?: string): AskField => ({ kind: 'text', label, placeholder, get: (l) => l.flow!.answers[key] ?? '', set: (v) => setAnswer(key, v) });
const answerYes = (key: string, label: string): AskField => ({ kind: 'yesno', label, get: (l) => yes(l.flow!.answers[key]), set: (v) => setAnswer(key, v) });
const need = (key: 'palletJackRequired' | 'liftgateRequired' | 'strapsOrLoadBarsRequired' | 'tarpsRequired' | 'chainsOrBindersRequired' | 'driverMustLoadUnload'): AskField => ({ kind: 'yesno', label: 'Needed?', get: (l) => l.call.loadingChecklist[key], set: (v) => setCall('loadingChecklist', { [key]: v }) });
const fee = (key: 'detention' | 'tonu', label: string, placeholder: string): AskField => ({
  kind: 'text', label, placeholder, get: (l) => l.call.accessorials[key].amount,
  set: (amount) => (l) => ({ call: { ...l.call, accessorials: { ...l.call.accessorials, [key]: { ...l.call.accessorials[key], amount } } } }),
});
const broker = (key: 'contactName' | 'phone' | 'email' | 'mcNumber', label: string): AskField => ({ kind: 'text', label, get: (l) => l.call.broker[key], set: (v) => setCall('broker', { [key]: v }) });

const open = (l: LoadFields, t: Truck | null) => ['flatbed', 'step_deck', 'other'].includes(l.call.loadBasics.equipmentRequired ?? t?.equipment ?? 'other');
const cold = (l: LoadFields, t: Truck | null) => (l.call.loadBasics.equipmentRequired ?? t?.equipment) === 'reefer';

export const setBrokerName = (name: string): LoadEdit => (l) => ({ brokerName: name, call: { ...l.call, broker: { ...l.call.broker, companyName: name } } });
export const setLoadNumber = (n: string): LoadEdit => (l) => ({ brokerLoadNumber: n, call: { ...l.call, broker: { ...l.call.broker, loadId: n } } });

export const QUESTIONS: Question[] = [
  { id: 'open', group: 'The load', question: 'Is the load still open?', fields: [answerYes('open', 'Open?')] },
  { id: 'number', group: 'The load', question: 'What is the load number?', fields: [{ kind: 'text', label: 'Load number', get: (l) => l.brokerLoadNumber, set: setLoadNumber }] },
  {
    id: 'goods', group: 'The load', question: 'What is it, and how heavy?', fields: [
      { kind: 'text', label: 'Goods', get: (l) => l.call.freight.commodity, set: (commodity) => setCall('freight', { commodity }) },
      { kind: 'number', label: 'Weight', unit: 'lbs', get: (l) => l.call.freight.totalWeightLbs, set: (totalWeightLbs) => setCall('freight', { totalWeightLbs }) },
      { kind: 'number', label: 'Pallets', get: (l) => l.call.freight.pallets, set: (pallets) => setCall('freight', { pallets }) },
    ],
  },
  {
    id: 'truck', group: 'The load', question: 'Which truck do you need?', fields: [
      { kind: 'truck', label: 'Truck type', get: (l) => l.call.loadBasics.equipmentRequired ?? '', set: (v) => setCall('loadBasics', { equipmentRequired: v in EQUIPMENT_LABELS ? (v as keyof typeof EQUIPMENT_LABELS) : null }) },
      { kind: 'number', label: 'Length', unit: 'ft', get: (l) => l.call.loadBasics.requiredLengthFeet, set: (requiredLengthFeet) => setCall('loadBasics', { requiredLengthFeet }) },
    ],
  },
  {
    id: 'temp', group: 'The load', question: 'What temperature?', show: cold, fields: [
      { kind: 'number', below0: true, label: 'Lowest', unit: '°F', get: (l) => l.call.loadBasics.reeferTempMinF, set: (reeferTempMinF) => setCall('loadBasics', { reeferTempMinF }) },
      { kind: 'number', below0: true, label: 'Highest', unit: '°F', get: (l) => l.call.loadBasics.reeferTempMaxF, set: (reeferTempMaxF) => setCall('loadBasics', { reeferTempMaxF }) },
    ],
  },
  { id: 'hazmat', group: 'The load', question: 'Is it hazmat?', fields: [{ kind: 'yesno', label: 'Hazmat?', get: (l) => l.call.loadBasics.hazmat, set: (hazmat) => setCall('loadBasics', { hazmat }) }] },
  { id: 'value', group: 'The load', question: 'What are the goods worth?', fields: [{ ...answer('cargoValue', 'Value', '$'), unit: '$' }] },

  { id: 'jack', group: 'Loading', question: 'Does the driver need a pallet jack?', show: (l, t) => !open(l, t), fields: [need('palletJackRequired')] },
  { id: 'gate', group: 'Loading', question: 'Does it need a liftgate?', show: (l, t) => !open(l, t), fields: [need('liftgateRequired')] },
  { id: 'straps', group: 'Loading', question: 'Straps or load bars?', fields: [need('strapsOrLoadBarsRequired')] },
  { id: 'tarps', group: 'Loading', question: 'Tarps?', show: open, fields: [need('tarpsRequired')] },
  { id: 'chains', group: 'Loading', question: 'Chains and binders?', show: open, fields: [need('chainsOrBindersRequired')] },
  { id: 'hands', group: 'Loading', question: 'Must the driver load or unload by hand?', fields: [need('driverMustLoadUnload')] },
  {
    id: 'lumper', group: 'Loading', question: 'Is there a lumper, and who pays?', fields: [
      { kind: 'yesno', label: 'Lumper?', get: (l) => l.call.lumper.expected, set: (expected) => setCall('lumper', { expected }) },
      answer('lumperPays', 'Who pays, and how?', 'Broker pays, send the receipt'),
    ],
  },

  { id: 'detention', group: 'Money', question: 'What do you pay for waiting (detention)?', fields: [fee('detention', 'Detention', '$50 an hour after 2 hours')] },
  {
    id: 'layover', group: 'Money', question: 'Is a layover possible, and what does it pay?', fields: [
      { kind: 'yesno', label: 'Layover?', get: (l) => l.flow!.layover, set: (layover) => setFlow({ layover }) },
      { kind: 'number', label: 'Layover pay', unit: '$ in all', get: (l) => l.flow!.layoverPay, set: (layoverPay) => setFlow({ layoverPay }) },
    ],
  },
  { id: 'tonu', group: 'Money', question: 'What if you cancel after the truck left (TONU)?', fields: [fee('tonu', 'TONU', '$250')] },
  { id: 'extraStop', group: 'Money', question: 'What does the extra stop pay?', show: (l) => l.call.stops.length > 2, fields: [{ kind: 'number', label: 'Extra stop pay', unit: '$ in all', get: (l) => l.flow!.extraStopPay, set: (extraStopPay) => setFlow({ extraStopPay }) }] },
  {
    id: 'pay', group: 'Money', question: 'When do you pay?', fields: [
      { kind: 'number', label: 'Days until paid', get: (l) => l.call.terms.paymentTermsDays, set: (paymentTermsDays) => setCall('terms', { paymentTermsDays }) },
      { kind: 'yesno', label: 'Quick pay?', get: (l) => l.call.terms.quickPay, set: (quickPay) => setCall('terms', { quickPay }) },
    ],
  },
  { id: 'factoring', group: 'Money', question: 'Do you work with our factoring company?', show: (_l, _t, c) => c?.usesFactoring === 'yes', fields: [answerYes('factoring', 'Accepted?')] },

  {
    id: 'broker', group: 'The broker', question: 'Who am I talking to?', fields: [
      { kind: 'text', label: 'Broker company', get: (l) => l.brokerName, set: setBrokerName },
      broker('contactName', 'Name'), broker('phone', 'Phone'), broker('email', 'Email'), broker('mcNumber', 'Broker’s MC number'),
    ],
  },
  { id: 'setup', group: 'The broker', question: 'How do we get set up with you?', fields: [{ kind: 'text', label: 'Email or link for the packet', get: (l) => l.flow!.packet.sendTo, set: (sendTo) => (l) => ({ flow: { ...l.flow!, packet: { ...l.flow!.packet, sendTo } } }) }] },
  {
    id: 'tracking', group: 'The broker', question: 'Does the driver need a tracking app?', fields: [
      { kind: 'yesno', label: 'App needed?', get: (l) => l.call.tracking.appRequired, set: (appRequired) => setCall('tracking', { appRequired }) },
      { kind: 'text', label: 'Which app?', get: (l) => l.call.tracking.appName, set: (appName) => setCall('tracking', { appName }) },
    ],
  },
  { id: 'rules', group: 'The broker', question: 'Any other rules?', fields: [{ kind: 'text', label: 'Rules', placeholder: 'No other goods on the truck, safety vest…', get: (l) => l.call.terms.restrictions, set: (restrictions) => setCall('terms', { restrictions }) }] },
];

const filled = (f: AskField, l: LoadFields) => {
  const v = f.get(l);
  return v !== null && v !== '' && v !== 'unknown';
};
/** The first field is the question itself; the others are extra. A tick also counts: asked, but no answer. */
export const isAnswered = (q: Question, l: LoadFields): boolean => Boolean(l.checks[`ask:${q.id}`]) || filled(q.fields[0], l);
export const questionsFor = (l: LoadFields, truck: Truck | null, carrier: Carrier | null): Question[] => QUESTIONS.filter((q) => !q.show || q.show(l, truck, carrier));

// ---------------------------------------------------------------------------
// The rate
// ---------------------------------------------------------------------------

export interface RateHelp {
  /** Under this the truck loses money. */
  floor: number | null;
  /** Leaves 15% of the rate. */
  target: number | null;
  /** A first number to say, with room to come down. */
  ask: number | null;
  market: { perMile: number; total: number | null; source: string; old: boolean; exact: boolean } | null;
  own: { stats: RateStats; where: string } | null;
  /** True things to say to get more. */
  arguments: string[];
}

const up25 = (n: number) => Math.ceil(n / 25) * 25;
const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

export function rateHelp(input: FilterInput): RateHelp {
  const { load, carrier, truck, rates, loads, now } = input;
  const p = profitOf(load, carrier, truck);
  const [pickup, drop] = [firstPickup(load), lastDelivery(load)];
  const equipment = truck?.equipment ?? load.call.loadBasics.equipmentRequired;
  const hit = pickup ? rateFor(rates, pickup, equipment) : null;
  const out = hit?.rate.outPerMile ?? null;
  const market = hit && out !== null ? { perMile: out, total: p.miles.loaded === null ? null : Math.round(out * p.miles.loaded), source: `${cityOf(hit.rate)}: ${sourceText(hit.rate)}`, old: isOld(hit.rate, new Date(now).toLocaleDateString('en-CA')), exact: hit.exact } : null;
  const target = p.breakEven === null ? null : Math.ceil(p.breakEven / 0.85);
  const ask = target === null && !market?.total ? null : up25(Math.max((target ?? 0) * 1.08, (market?.total ?? 0) * 1.05));

  const lane = { originCity: pickup?.city ?? '', originState: pickup?.state ?? '', destinationCity: drop?.city ?? '', destinationState: drop?.state ?? '' };
  const history = pickup?.state && drop?.state ? marketHistory(loads.filter((l) => l.id !== load.id).map(historyFromLoad).filter((r) => r !== null), lane, equipment) : null;
  const own = history?.bookedStats.withRate ? { stats: history.bookedStats, where: `${lane.originState.toUpperCase()} to ${lane.destinationState.toUpperCase()}` } : null;

  const say: string[] = [];
  const dest = marketFacts(input);
  const need = hit ? demand(hit.rate) : null;
  if (need?.level === 'strong') say.push(`There are ${need.perTruck} loads for each truck around ${cityOf(hit!.rate)}. Trucks are hard to find.`);
  if (p.miles.empty !== null && p.miles.empty >= 50) say.push(`The truck drives ${p.miles.empty} empty miles to your pickup.`);
  if (dest.direction === 'backhaul' || dest.demand?.level === 'weak') say.push(`${dest.place} is a weak market. The truck will have a hard time to get out.`);
  if (p.tolls.amount) say.push(`There are ${usd(p.tolls.amount)} of tolls on the way.`);
  if (load.call.stops.length > 2) say.push(`It has ${load.call.stops.length} stops, and every stop takes hours.`);
  if (p.hills?.word === 'mountains') say.push('The road goes over mountains. That costs time and fuel.');
  const w = load.call.freight.totalWeightLbs;
  if (w !== null && w >= 40_000) say.push(`It is heavy: ${w.toLocaleString('en-US')} lbs.`);
  if (load.call.loadingChecklist.driverMustLoadUnload === 'yes') say.push('The driver must load or unload by hand.');
  if (load.call.loadingChecklist.tarpsRequired === 'yes') say.push('The load needs tarps.');
  const open = pickup?.date ? Date.parse(`${pickup.date}T23:59:00`) - now : null;
  if (open !== null && open > 0 && open < 36 * 3_600_000) say.push('It picks up very soon, and the truck is ready.');
  if (market && load.call.rate.brokerBaseRate !== null && market.total !== null && load.call.rate.brokerBaseRate < market.total * 0.97) say.push(`Loads out of ${cityOf(hit!.rate)} pay about $${out!.toFixed(2)} a mile (${sourceText(hit!.rate)}). Your rate is under that.`);
  return { floor: p.breakEven, target, ask, market, own, arguments: say };
}
