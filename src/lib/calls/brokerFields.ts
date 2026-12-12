/** Connects the broker script's questions to the load form, so nothing is typed twice. */
import type { BrokerCallTerms, LoadDraft } from '@/types/load';
import type { CallData, CallValue } from '@/types/call';

/** "pick" = always has a value, so it can be changed but not emptied. */
type Kind = 'text' | 'number' | 'yesno' | 'flag' | 'pick';

export const emptyTerms = (): BrokerCallTerms => ({
  negotiable: 'unknown',
  ourAsk: null,
  brokerCounter: null,
  paymentTermsDays: null,
  quickPay: 'unknown',
  quickPayFeePercent: null,
  packetRequired: 'unknown',
  docsNeeded: '',
  restrictions: '',
});

/** Question key → place in the load form. "pickup" is the first pickup and "delivery" the last delivery. */
const FIELDS: Record<string, [path: string, kind: Kind]> = {
  b_company: ['broker.companyName', 'text'],
  b_contact: ['broker.contactName', 'text'],
  b_phone: ['broker.phone', 'text'],
  b_email: ['broker.email', 'text'],
  b_mc: ['broker.mcNumber', 'text'],
  b_loadId: ['broker.loadId', 'text'],
  stillAvailable: ['firstQuestions.loadStillAvailable', 'flag'],
  truckLocation: ['miles.currentTruckLocation', 'text'],
  commodity: ['freight.commodity', 'text'],
  weight: ['freight.totalWeightLbs', 'number'],
  equipment: ['loadBasics.equipmentRequired', 'pick'],
  lengthNeeded: ['loadBasics.requiredLengthFeet', 'number'],
  pallets: ['freight.pallets', 'number'],
  pieces: ['freight.pieces', 'number'],
  hazmat: ['loadBasics.hazmat', 'yesno'],
  tempMin: ['loadBasics.reeferTempMinF', 'number'],
  tempMax: ['loadBasics.reeferTempMaxF', 'number'],
  dimLength: ['freight.dimensions.0.lengthIn', 'number'],
  dimWidth: ['freight.dimensions.0.widthIn', 'number'],
  dimHeight: ['freight.dimensions.0.heightIn', 'number'],
  dimQty: ['freight.dimensions.0.quantity', 'number'],
  stackable: ['freight.stackable', 'yesno'],
  handling: ['freight.specialHandlingNotes', 'text'],
  loadedMiles: ['miles.loadedMiles', 'number'],
  deadhead: ['miles.deadheadToPickup', 'number'],
  driverAssist: ['loadingChecklist.driverAssistRequired', 'yesno'],
  palletJack: ['loadingChecklist.palletJackRequired', 'yesno'],
  liftgate: ['loadingChecklist.liftgateRequired', 'yesno'],
  loadBars: ['loadingChecklist.strapsOrLoadBarsRequired', 'yesno'],
  tarps: ['loadingChecklist.tarpsRequired', 'yesno'],
  chains: ['loadingChecklist.chainsOrBindersRequired', 'yesno'],
  seal: ['loadingChecklist.sealRequired', 'yesno'],
  lumperExpected: ['lumper.expected', 'yesno'],
  lumperAmount: ['lumper.estimatedAmount', 'number'],
  lumperNotes: ['lumper.notes', 'text'],
  detentionFree: ['accessorials.detention.freeTimeHours', 'text'],
  detentionAmount: ['accessorials.detention.amount', 'text'],
  layoverAmount: ['accessorials.layover.amount', 'text'],
  tonuAmount: ['accessorials.tonu.amount', 'text'],
  offer: ['rate.brokerBaseRate', 'number'],
  allIn: ['rate.isAllIn', 'yesno'],
  negotiable: ['terms.negotiable', 'yesno'],
  ourAsk: ['terms.ourAsk', 'number'],
  brokerCounter: ['terms.brokerCounter', 'number'],
  payDays: ['terms.paymentTermsDays', 'number'],
  quickPay: ['terms.quickPay', 'yesno'],
  quickPayFee: ['terms.quickPayFeePercent', 'number'],
  packetRequired: ['terms.packetRequired', 'yesno'],
  docsNeeded: ['terms.docsNeeded', 'text'],
  restrictions: ['terms.restrictions', 'text'],
  trackApp: ['tracking.appRequired', 'yesno'],
  trackAppName: ['tracking.appName', 'text'],
  checkCalls: ['tracking.checkCallFrequency', 'text'],
};
for (const [p, stop] of [['pu', 'pickup'], ['de', 'delivery']]) {
  const parts: Record<string, [string, Kind]> = {
    facility: ['facilityName', 'text'],
    street: ['streetAddress', 'text'],
    city: ['city', 'text'],
    state: ['state', 'text'],
    zip: ['zip', 'text'],
    date: ['date', 'text'],
    start: ['startTime', 'text'],
    end: ['endTime', 'text'],
    tz: ['timeZone', 'pick'],
    fcfs: ['fcfs', 'yesno'],
    method: ['loadingMethod', 'pick'],
    ref: ['referenceNumber', 'text'],
    notes: ['notes', 'text'],
  };
  for (const [key, [field, kind]] of Object.entries(parts)) FIELDS[`${p}_${key}`] = [`${stop}.${field}`, kind];
}

/** The zone most of each state is in. Split states (TX, FL, TN, KY, IN…) must be checked by the dispatcher. */
const ZONES: Record<string, string> = {
  'America/New_York': 'CT DC DE FL GA IN KY MA MD ME MI NC NH NJ NY OH PA RI SC VA VT WV',
  'America/Chicago': 'AL AR IA IL KS LA MN MO MS ND NE OK SD TN TX WI',
  'America/Denver': 'CO ID MT NM UT WY',
  'America/Phoenix': 'AZ',
  'America/Los_Angeles': 'CA NV OR WA',
  'America/Anchorage': 'AK',
  'Pacific/Honolulu': 'HI',
};
export const zoneForState = (state: string): string | null =>
  Object.entries(ZONES).find(([, states]) => states.split(' ').includes(state.trim().toUpperCase()))?.[0] ?? null;

type Tree = Record<string, unknown>;

/** "pickup.city" → ["stops", "0", "city"] */
function realPath(draft: LoadDraft, path: string): string[] | null {
  const [head, ...rest] = path.split('.');
  if (head !== 'pickup' && head !== 'delivery') return [head, ...rest];
  const index = head === 'pickup' ? draft.stops.findIndex((s) => s.type === 'pickup') : draft.stops.findLastIndex((s) => s.type === 'delivery');
  return index < 0 ? null : ['stops', String(index), ...rest];
}

const read = (root: unknown, path: string[]): unknown => path.reduce<unknown>((at, key) => (at as Tree | undefined)?.[key], root);

function write<T>(root: T, path: string[], value: unknown): T {
  const [key, ...rest] = path;
  const copy = (Array.isArray(root) ? [...root] : { ...(root as object) }) as Tree;
  copy[key] = rest.length ? write(copy[key] ?? {}, rest, value) : value;
  return copy as T;
}

export const isLoadField = (key: string): boolean => key in FIELDS;

/** The load form as script answers. Unknown stays empty. */
export function dataFromDraft(draft: LoadDraft): CallData {
  const full = { ...draft, terms: draft.terms ?? emptyTerms() };
  const out: CallData = {};
  for (const [key, [path, kind]] of Object.entries(FIELDS)) {
    const at = realPath(full, path);
    const v = at ? read(full, at) : undefined;
    if (v === undefined || v === null || v === '' || v === 'unknown') continue;
    if (kind === 'flag') {
      if (v === true) out[key] = 'yes';
    } else {
      out[key] = String(v);
    }
  }
  return out;
}

/** Writes script answers into the load form. Anything else is left for the call itself. */
export function applyToDraft(draft: LoadDraft, patch: CallData): LoadDraft {
  let next: LoadDraft = { ...draft, terms: draft.terms ?? emptyTerms() };
  for (const [key, value] of Object.entries(patch)) {
    const field = FIELDS[key];
    const at = field && realPath(next, field[0]);
    if (!at || (field[1] === 'pick' && !value)) continue;
    const previous = String(read(next, at) ?? '');
    next = write(next, at, convert(value, field[1]));
    const text = String(value).trim();
    // The time zone follows the state, unless the dispatcher already chose another one.
    if (/^(pu|de)_state$/.test(key)) {
      const zonePath = [...at.slice(0, -1), 'timeZone'];
      const zone = zoneForState(text);
      const current = read(next, zonePath);
      if (zone && (current === (zoneForState(previous) ?? 'America/Chicago') || current === 'America/Chicago')) next = write(next, zonePath, zone);
    }
    if (/^(detention|layover|tonu)Amount$/.test(key)) next = write(next, ['accessorials', key.replace('Amount', ''), 'applies'], text ? 'yes' : 'unknown');
    if (/_fcfs$/.test(key)) next = write(next, [...at.slice(0, -1), 'appointmentRequired'], value === 'yes' ? 'no' : 'yes');
  }
  return next;
}

function convert(value: CallValue, kind: Kind): unknown {
  const text = Array.isArray(value) ? value.join(', ') : value;
  if (kind === 'flag') return text === 'yes';
  if (kind === 'yesno') return text === 'yes' || text === 'no' ? text : 'unknown';
  if (kind === 'number') {
    const n = Number(text.replace(/,/g, ''));
    return text.trim() && Number.isFinite(n) ? n : null;
  }
  return text;
}
