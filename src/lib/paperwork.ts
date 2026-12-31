/** Steps 6 to 8: setup with the broker, the rate confirmation, and what to send to the driver. Pure. */
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import { cityOf, firstPickup, lastDelivery, milesOf, normalizeMc, normalizeName, routeOf, stopAddress, stopTime } from '@/lib/loads';
import type { Carrier } from '@/types/carrier';
import type { LoadFields, LoadRecord } from '@/types/loadRecord';
import type { LoadStop } from '@/types/load';

const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

// ---------------------------------------------------------------------------
// Step 6: carrier setup
// ---------------------------------------------------------------------------

export const SETUP_STEPS: { id: string; label: string; about: string }[] = [
  { id: 'setup:received', label: 'Packet received', about: 'By email, or as a link to fill in online.' },
  { id: 'setup:read', label: 'Read the agreement', about: 'Look for payment days, fees and claims rules.' },
  { id: 'setup:filled', label: 'Filled in and signed', about: 'The carrier signs, or you if the carrier gave you that right in writing.' },
  { id: 'setup:sent', label: 'Sent back with the papers', about: 'W-9, insurance and MC letter go with it.' },
  { id: 'setup:insurance', label: 'Broker is on the insurance', about: 'If they ask for it, the insurance agent sends a COI with the broker’s name on it.' },
  { id: 'setup:approved', label: 'Broker says: you are set up', about: 'Wait for this before you count on the load.' },
];

const sameBroker = (a: LoadFields, b: LoadFields) => {
  const [x, y] = [normalizeMc(a.call.broker.mcNumber), normalizeMc(b.call.broker.mcNumber)];
  return x && y ? x === y : Boolean(normalizeName(a.brokerName)) && normalizeName(a.brokerName) === normalizeName(b.brokerName);
};
/** An earlier load of this carrier where the same broker already said: you are set up. */
export const setupBefore = (load: LoadRecord, loads: LoadRecord[], carrierId: string | null): LoadRecord | null =>
  loads.find((l) => l.id !== load.id && carrierId !== null && l.carrierId === carrierId && l.checks['setup:approved'] && sameBroker(l, load)) ?? null;
/** The newest other load with this broker, to fill in phone and email. */
export const knownBroker = (load: LoadRecord, loads: LoadRecord[]): LoadRecord | null =>
  loads.filter((l) => l.id !== load.id && sameBroker(l, load)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;

/** What brokers ask in a packet, from the carrier's record. Empty text = missing. */
export const packetDetails = (c: Carrier): { label: string; text: string }[] => [
  { label: 'Company name', text: c.companyName },
  { label: 'Other name (DBA)', text: c.dbaName || (c.companyName ? 'None saved' : '') },
  { label: 'MC number', text: c.mcNumber }, { label: 'DOT number', text: c.dotNumber }, { label: 'Address', text: c.address }, { label: 'Owner or contact', text: c.ownerName },
  { label: 'Phone', text: c.phone }, { label: 'Email', text: c.email }, { label: 'Phone at night', text: c.afterHoursContact },
  { label: 'Insurance agent', text: [c.insurance.agentName, c.insurance.agentPhone].filter((x) => x.trim()).join(', ') },
  { label: 'Auto liability', text: c.insurance.autoLiability === null ? '' : usd(c.insurance.autoLiability) }, { label: 'Cargo insurance', text: c.insurance.cargo === null ? '' : usd(c.insurance.cargo) },
  { label: 'Paid through', text: c.usesFactoring === 'yes' ? `Factoring: ${c.factoringCompany || 'name missing'}` : c.usesFactoring === 'no' ? 'Direct to the carrier' : '' },
];

// ---------------------------------------------------------------------------
// Step 7: rate confirmation
// ---------------------------------------------------------------------------

export interface RcRow { id: string; label: string; agreed: string; important?: boolean }

const when = (s: LoadStop | undefined) => stopTime(s);
/** What was agreed, row by row. Empty = nothing was agreed or noted. */
export function rcRows(l: LoadFields, carrier: Carrier | null): RcRow[] {
  const { freight: f, loadBasics: b, accessorials: a, terms } = l.call;
  const stops = l.call.stops.flatMap((s, i): RcRow[] => {
    const same = l.call.stops.filter((x) => x.type === s.type);
    const name = `${s.type === 'pickup' ? 'Pickup' : 'Delivery'}${same.length > 1 ? ` ${same.indexOf(s) + 1}` : ''}`;
    return [{ id: `place:${s.id || i}`, label: `${name} address`, agreed: [s.facilityName.trim(), stopAddress(s)].filter(Boolean).join(', '), important: true }, { id: `time:${s.id || i}`, label: `${name} time`, agreed: when(s), important: true }];
  });
  return [
    { id: 'rate', label: 'Total rate', agreed: l.flow?.rateAgreedAt && l.call.rate.brokerBaseRate !== null ? usd(l.call.rate.brokerBaseRate) : '', important: true },
    { id: 'number', label: 'Load number', agreed: l.brokerLoadNumber.trim() },
    { id: 'broker', label: 'Broker', agreed: [l.brokerName.trim(), l.call.broker.mcNumber.trim() && `MC ${normalizeMc(l.call.broker.mcNumber)}`].filter(Boolean).join(', '), important: true },
    { id: 'carrier', label: 'Carrier', agreed: carrier ? [carrier.companyName.trim(), carrier.mcNumber.trim() && `MC ${normalizeMc(carrier.mcNumber)}`].filter(Boolean).join(', ') : '', important: true },
    ...stops,
    { id: 'goods', label: 'Goods', agreed: f.commodity.trim() },
    { id: 'weight', label: 'Weight', agreed: f.totalWeightLbs === null ? '' : `${f.totalWeightLbs.toLocaleString('en-US')} lbs` },
    { id: 'truck', label: 'Truck type', agreed: [b.equipmentRequired && EQUIPMENT_LABELS[b.equipmentRequired], b.requiredLengthFeet && `${b.requiredLengthFeet} ft`].filter(Boolean).join(', ') },
    ...(b.reeferTempMinF !== null || b.reeferTempMaxF !== null ? [{ id: 'temp', label: 'Temperature', agreed: `${[...new Set([b.reeferTempMinF, b.reeferTempMaxF].filter((x) => x !== null))].join(' to ')} °F`, important: true }] : []),
    { id: 'detention', label: 'Detention', agreed: a.detention.amount.trim() },
    ...(l.flow?.layover === 'yes' ? [{ id: 'layover', label: 'Layover pay', agreed: l.flow.layoverPay === null ? '' : usd(l.flow.layoverPay) }] : []),
    ...(l.call.stops.length > 2 ? [{ id: 'extraStop', label: 'Extra stop pay', agreed: l.flow?.extraStopPay == null ? '' : usd(l.flow.extraStopPay) }] : []),
    { id: 'tonu', label: 'TONU', agreed: a.tonu.amount.trim() },
    { id: 'lumper', label: 'Lumper', agreed: l.call.lumper.expected === 'no' ? 'None' : (l.flow?.answers.lumperPays ?? '').trim() },
    { id: 'pay', label: 'Paid after', agreed: terms.paymentTermsDays === null ? '' : `${terms.paymentTermsDays} days` },
  ];
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9.]/g, '');
const onlyNumber = (s: string) => (/^[$\s]*[\d,]+(\.\d+)?\s*(lbs?|pounds|days?|dollars|ft|usd)?$/i.test(s.trim()) ? Number(s.replace(/[^\d.]/g, '')) : null);
/** Does the paper say the same? null = cannot tell, so a person must look. */
export function sameText(agreed: string, onPaper: string): boolean | null {
  if (!agreed.trim() || !onPaper.trim()) return null;
  const [a, b] = [onlyNumber(agreed), onlyNumber(onPaper)];
  if (a !== null && b !== null) return a === b;
  // Different words can mean the same address or time.
  return plain(agreed) === plain(onPaper) ? true : null;
}

export type RcState = 'same' | 'different' | 'look' | 'open';
/** same / different = settled. look = the words differ, a person decides. open = not checked yet. */
export function rcState(row: RcRow, entry: { same: boolean | null; value: string } | undefined): RcState {
  if (entry && entry.same !== null) return entry.same ? 'same' : 'different';
  if (!entry?.value.trim()) return 'open';
  const same = sameText(row.agreed, entry.value);
  return same === null ? 'look' : same ? 'same' : 'different';
}

export function correctionMessage(l: LoadFields, rows: RcRow[]): string {
  const wrong = rows.filter((r) => rcState(r, l.flow?.rc[r.id]) === 'different');
  if (!wrong.length) return '';
  return [
    `Hi${l.call.broker.contactName.trim() ? ` ${l.call.broker.contactName.trim()}` : ''},`, '', `Please correct the rate confirmation for load ${l.brokerLoadNumber.trim() || '(number)'}:`,
    ...wrong.map((r) => `- ${r.label}: ${l.flow?.rc[r.id]?.value.trim() ? `it says "${l.flow.rc[r.id].value.trim()}", ` : ''}${r.agreed ? `we agreed "${r.agreed}"` : 'please check this'}`),
    '', 'Please send a new one and we will sign it right away. Thank you.',
  ].join('\n');
}

export const RC_READ: { id: string; label: string }[] = [
  { id: 'rc:tracking', label: 'Tracking: which app, and is there a fine without it?' },
  { id: 'rc:late', label: 'Fines for being late, and how to report a delay' },
  { id: 'rc:detention', label: 'Detention: what proof they want, and how soon' },
  { id: 'rc:pod', label: 'How soon the signed delivery paper (POD) must be sent, and where' },
  { id: 'rc:lumper', label: 'Lumper: receipt and approval before paying' },
  { id: 'rc:seal', label: 'Seal, temperature and “no other goods” rules' },
  { id: 'rc:rebroker', label: 'No giving the load to another carrier' },
];
export const RC_SIGN: { id: string; label: string }[] = [
  { id: 'rc:signed', label: 'Rate confirmation signed' }, { id: 'rc:returned', label: 'Signed copy sent back to the broker' }, { id: 'rc:saved', label: 'Both copies saved here' },
];

// ---------------------------------------------------------------------------
// Steps 5 and 8: the driver
// ---------------------------------------------------------------------------

const stopName = (l: LoadFields, s: LoadStop) => {
  const same = l.call.stops.filter((x) => x.type === s.type);
  return `${s.type === 'pickup' ? 'PICKUP' : 'DELIVERY'}${same.length > 1 ? ` ${same.indexOf(s) + 1}` : ''}`;
};
const goods = (l: LoadFields) => {
  const f = l.call.freight;
  return [f.commodity.trim(), f.totalWeightLbs !== null && `${f.totalWeightLbs.toLocaleString('en-US')} lbs`, f.pallets !== null && `${f.pallets} pallets`].filter(Boolean).join(', ');
};
const MUST: [keyof LoadFields['call']['loadingChecklist'], string][] = [
  ['palletJackRequired', 'pallet jack'], ['liftgateRequired', 'liftgate'], ['strapsOrLoadBarsRequired', 'straps or load bars'], ['tarpsRequired', 'tarps'], ['chainsOrBindersRequired', 'chains and binders'], ['edgeProtectorsRequired', 'edge protectors'],
];
export const bringList = (l: LoadFields): string[] => MUST.filter(([k]) => l.call.loadingChecklist[k] === 'yes').map(([, name]) => name);
const temp = (l: LoadFields) => {
  const { reeferTempMinF: low, reeferTempMaxF: high } = l.call.loadBasics;
  return low === null && high === null ? '' : `${[...new Set([low, high].filter((x) => x !== null))].join(' to ')} °F`;
};

/** Short: what a driver needs to say yes or no. What is unknown is said, not hidden. */
export function driverOffer(l: LoadRecord, pay: string): { label: string; text: string }[] {
  const m = milesOf(l);
  const [p, d] = [firstPickup(l), lastDelivery(l)];
  const more = l.call.stops.length - 2;
  const bring = bringList(l);
  return [
    { label: 'From', text: [cityOf(p), stopTime(p)].filter(Boolean).join(', ') },
    { label: 'To', text: [cityOf(d), stopTime(d)].filter(Boolean).join(', ') },
    ...(more > 0 ? [{ label: 'More stops', text: String(more) }] : []),
    { label: 'Miles', text: m.loaded === null ? '' : `${m.loaded} loaded${m.empty === null ? '' : `, ${m.empty} empty to the pickup`}` },
    { label: 'Goods', text: goods(l) },
    ...(temp(l) ? [{ label: 'Temperature', text: temp(l) }] : []),
    ...(bring.length ? [{ label: 'You need', text: bring.join(', ') }] : []),
    ...(l.call.loadingChecklist.driverMustLoadUnload === 'yes' ? [{ label: 'By hand', text: 'You must help with loading or unloading' }] : []),
    ...(l.flow?.layover === 'yes' ? [{ label: 'Layover', text: l.flow.layoverPay === null ? 'Yes, the pay is unknown' : `Yes, it pays ${usd(l.flow.layoverPay)}` }] : []),
    ...(pay ? [{ label: 'Pay', text: pay }] : []),
  ];
}
export const offerText = (rows: { label: string; text: string }[]): string => ['New load, OK for you?', ...rows.map((r) => `${r.label}: ${r.text || 'not known yet'}`)].join('\n');

/** The full message for the driver. Lines without an answer are left out, and `missing` says which. */
export function dispatchMessage(l: LoadRecord, driverName: string, withRate: boolean): { text: string; missing: string[] } {
  const missing: string[] = [];
  const line = (label: string, value: string, important = false) => {
    if (!value.trim()) {
      if (important) missing.push(label.toLowerCase());
      return [];
    }
    return [`${label}: ${value.trim()}`];
  };
  const stops = l.call.stops.flatMap((s) => {
    const name = stopName(l, s);
    const low = name.toLowerCase();
    if (!s.streetAddress.trim()) missing.push(`${low} street address`);
    if (!stopTime(s)) missing.push(`${low} time`);
    if (!s.referenceNumber.trim() && s.type === 'pickup') missing.push(`${low} number`);
    return [
      '', name, ...[s.facilityName.trim(), stopAddress(s) || 'Address: not known yet'].filter(Boolean), ...line('Time', stopTime(s)), ...line('Number', s.referenceNumber),
      ...line('Contact', [s.contactName.trim(), s.contactPhone.trim()].filter(Boolean).join(', ')), ...line('Note', s.notes),
    ];
  });
  const route = routeOf(l)?.route;
  const hard = route?.facts.hills?.steep.filter((h) => h.hard) ?? [];
  const bring = bringList(l);
  const t = l.call.tracking;
  const b = l.call.broker;
  const text = [
    `${driverName.trim() ? `Hi ${driverName.trim()}, here` : 'Here'} is your load.`, ...line('Load number', l.brokerLoadNumber, true), ...line('Broker', l.brokerName),
    ...stops, '', 'LOAD', ...line('Goods', goods(l), true), ...line('Set the reefer to', temp(l)), ...(bring.length ? [`Bring: ${bring.join(', ')}`] : []),
    ...(l.call.loadingChecklist.driverMustLoadUnload === 'yes' ? ['You must help with loading or unloading.'] : []),
    ...line('Miles', (() => { const m = milesOf(l); return m.loaded === null ? '' : `${m.loaded} loaded${m.empty === null ? '' : `, ${m.empty} empty`}`; })()),
    ...(route ? line('Main roads', route.name) : []), ...(route?.facts.limits.length ? [`Careful: ${route.facts.limits.slice(0, 2).join('; ')}. Ask the stop for the truck entrance.`] : []), ...(hard.length ? [`Steep downhill: ${hard.slice(0, 3).map((h) => `${h.where}${h.near ? ` near ${h.near}` : ''}, ${h.grade}% for ${h.miles} miles`).join('; ')}. Low gear, go slow.`] : []),
    ...(withRate && l.call.rate.brokerBaseRate !== null ? [`Rate: ${usd(l.call.rate.brokerBaseRate)}`] : []),
    '', 'PLEASE',
    '- Check the weight, count and address on the BOL before you leave.', '- Send me a photo of the BOL when loaded, and of the signed POD after delivery.', '- Text me when you arrive and when you leave each stop.',
    ...(l.call.accessorials.detention.amount.trim() ? [`- Waiting pay is ${l.call.accessorials.detention.amount.trim()}. Get your in and out times written on the BOL.`] : []),
    ...(t.appRequired === 'yes' ? [`- Turn on the tracking app${t.appName.trim() ? ` ${t.appName.trim()}` : ''} before the pickup.`] : []),
    ...(l.call.lumper.expected === 'yes' ? ['- There is a lumper. Call me before you pay, and keep the receipt.'] : []),
    ...(l.call.terms.restrictions.trim() ? [`- ${l.call.terms.restrictions.trim()}`] : []), '- Follow your truck GPS and all road signs. Rest when you must. Call me if anything changes.',
    ...(l.flow?.driverNotes.trim() ? ['', l.flow.driverNotes.trim()] : []),
    ...([b.contactName.trim(), b.phone.trim()].some(Boolean) ? ['', `Broker contact: ${[b.contactName.trim(), b.phone.trim()].filter(Boolean).join(', ')}. Call me first.`] : []),
  ].join('\n');
  return { text, missing };
}

export const GO_STEPS: { id: string; label: string; href?: string; link?: string }[] = [
  { id: 'go:rc', label: 'Signed rate confirmation is back with the broker', href: '/workflow/rate-confirmation', link: 'Step 7' },
  { id: 'go:hours', label: 'Driver has enough legal hours for the trip' },
  { id: 'go:truck', label: 'Truck and trailer are ready, and the equipment is on board' },
  { id: 'go:weather', label: 'Weather on the way checked', href: '/weather', link: 'Route Weather' },
  { id: 'go:traffic', label: 'Traffic to the pickup checked', href: '/traffic', link: 'Live Traffic' },
  { id: 'go:message', label: 'Dispatch message sent to the driver' },
  { id: 'go:confirmed', label: 'Driver read it and said yes' },
  { id: 'go:tracking', label: 'Tracking app works, if the broker wants one' },
  { id: 'go:broker', label: 'Broker has the driver’s name, phone, truck and trailer number' },
  { id: 'go:rolling', label: 'Driver is on the way to the pickup' },
];
