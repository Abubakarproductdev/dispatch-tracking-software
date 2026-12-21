/**
 * The driver dispatch sheet: everything the driver needs, built from the load.
 * Carrier pay is never shown on it. No file or network access here.
 */
import type { CallDetails, LoadFields, SheetVersion } from '@/types/loadRecord';
import type { SavedRoutePlan } from '@/types/weather';
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import { stopTimeText } from '@/lib/loadStages';

export interface SheetStop {
  number: number;
  kind: 'Pickup' | 'Delivery';
  facility: string;
  address: string;
  mapUrl: string | null;
  time: string;
  appointment: string;
  reference: string;
  contact: string;
  notes: string;
}

export interface DriverSheet {
  loadNumber: string;
  carrier: { name: string; phone: string; afterHours: string };
  dispatcher: { name: string; phone: string };
  driver: { name: string; phone: string };
  truck: string;
  broker: { name: string; contact: string; phone: string; email: string };
  stops: SheetStop[];
  freight: { commodity: string; weight: string; pallets: string; pieces: string; equipment: string };
  rules: string[];
  tracking: string[];
  reminders: string[];
  /** From the last Route weather check. Not part of the version fingerprint: re-checking weather does not make the sheet "outdated". */
  weather: SheetWeather | null;
}

export interface SheetWeather {
  checkedAt: string;
  route: string;
  level: 'red' | 'amber' | 'green';
  warnings: string[];
  advice: string[];
}

/** Weather lines for the driver from a saved route check. */
export function sheetWeather(plan: SavedRoutePlan | null): SheetWeather | null {
  if (!plan) return null;
  return {
    checkedAt: plan.checkedAt,
    route: plan.waypoints.map((w) => w.name || w.label).join(' → '),
    level: plan.level,
    warnings: plan.waypoints.filter((w) => w.warnings.length).map((w) => `${w.name || w.label}${w.eta ? ` (about ${w.eta})` : ''}: ${w.warnings.join('; ')}`),
    advice: plan.recommendations.slice(0, 5),
  };
}

const unknown = (v: string | number | null | undefined, suffix = '') =>
  v === null || v === undefined || (typeof v === 'string' && !v.trim()) ? 'Unknown' : `${typeof v === 'number' ? v.toLocaleString('en-US') : v.trim()}${suffix}`;

function mapUrl(s: CallDetails['stops'][number]): string | null {
  const address = [s.streetAddress, s.city, s.state, s.zip].map((x) => x.trim()).filter(Boolean).join(', ');
  return address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : null;
}

export function buildDriverSheet(
  load: Pick<LoadFields, 'brokerLoadNumber' | 'brokerName' | 'carrierName' | 'truckLabel' | 'call'> & { routePlan?: SavedRoutePlan | null },
  people: {
    carrierPhone: string;
    carrierAfterHours: string;
    dispatcherName: string;
    dispatcherPhone: string;
    driverName: string;
    driverPhone: string;
  }
): DriverSheet {
  const c = load.call;
  const lc = c.loadingChecklist;
  const yes = (v: string) => v === 'yes';

  const rules: string[] = [];
  if (c.loadBasics.equipmentRequired === 'reefer') {
    const min = c.loadBasics.reeferTempMinF;
    const max = c.loadBasics.reeferTempMaxF;
    rules.push(`Reefer temperature: ${min ?? '?'}–${max ?? '?'} °F, ${c.loadBasics.reeferMode === 'cycle' ? 'cycle' : c.loadBasics.reeferMode === 'continuous' ? 'continuous' : 'mode unknown: ask dispatch'}`);
  }
  if (yes(c.loadBasics.hazmat)) rules.push('HAZMAT load: placards and papers required');
  if (yes(lc.liftgateRequired)) rules.push('Liftgate needed');
  if (yes(lc.palletJackRequired)) rules.push('Pallet jack needed');
  if (yes(lc.driverAssistRequired) || yes(lc.driverMustLoadUnload)) rules.push('Driver assist / driver loads or unloads');
  if (yes(lc.strapsOrLoadBarsRequired)) rules.push('Straps / load bars needed');
  if (yes(lc.tarpsRequired)) rules.push('Tarps needed');
  if (yes(lc.chainsOrBindersRequired)) rules.push('Chains / binders needed');
  if (yes(lc.sealRequired)) rules.push('Seal required: write the seal number on the BOL and send it to dispatch');
  if (yes(lc.palletExchangeRequired)) rules.push('Pallet exchange');
  if (yes(lc.washoutRequired)) rules.push('Trailer washout required');
  if (lc.ppeAndSiteRules.trim()) rules.push(`Site rules / PPE: ${lc.ppeAndSiteRules.trim()}`);
  if (c.lumper.expected !== 'no') {
    rules.push(
      `${c.lumper.expected === 'yes' ? 'Lumper expected' : 'Lumper possible'}: call dispatch before paying${c.lumper.approvalCodeNeeded === 'yes' ? ' (approval code needed)' : ''}, and get a receipt`
    );
  }
  const det = c.accessorials.detention;
  if (det.applies === 'yes') rules.push(`Detention: ${det.freeTimeHours ? `${det.freeTimeHours} h free time` : 'free time unknown'}. Note your in/out times and call dispatch before leaving a facility after a long wait`);
  if (c.freight.specialHandlingNotes.trim()) rules.push(`Handling: ${c.freight.specialHandlingNotes.trim()}`);

  const tracking: string[] = [];
  if (yes(c.tracking.appRequired)) tracking.push(`Tracking app required: ${unknown(c.tracking.appName)}`);
  if (yes(c.tracking.eldRequired)) tracking.push('ELD tracking required');
  if (c.tracking.checkCallFrequency.trim()) tracking.push(`Check calls: ${c.tracking.checkCallFrequency.trim()}`);
  if (yes(c.tracking.arrivalDepartureUpdatesRequired)) tracking.push('Send arrival and departure updates at every stop');
  if (yes(c.tracking.photoPodBolRequired)) tracking.push('Send photos of the BOL and POD');
  if (c.tracking.otherInstructions.trim()) tracking.push(c.tracking.otherInstructions.trim());

  return {
    loadNumber: load.brokerLoadNumber || 'Unknown',
    carrier: { name: unknown(load.carrierName), phone: unknown(people.carrierPhone), afterHours: unknown(people.carrierAfterHours) },
    dispatcher: { name: unknown(people.dispatcherName), phone: unknown(people.dispatcherPhone) },
    driver: { name: unknown(people.driverName), phone: unknown(people.driverPhone) },
    truck: unknown(load.truckLabel),
    broker: { name: unknown(load.brokerName), contact: unknown(c.broker.contactName), phone: unknown(c.broker.phone), email: unknown(c.broker.email) },
    stops: c.stops.map((s, i) => ({
      number: i + 1,
      kind: s.type === 'pickup' ? 'Pickup' : 'Delivery',
      facility: unknown(s.facilityName),
      address: [s.streetAddress, s.city, s.state, s.zip].map((x) => x.trim()).filter(Boolean).join(', ') || 'Unknown',
      mapUrl: mapUrl(s),
      time: stopTimeText(s),
      appointment: s.appointmentRequired === 'yes' ? (s.appointmentConfirmed === 'yes' ? 'Appointment confirmed' : 'Appointment NOT confirmed yet: ask dispatch') : s.appointmentRequired === 'no' ? 'No appointment' : 'Appointment: unknown',
      reference: unknown(s.referenceNumber),
      contact: [s.contactName.trim(), s.contactPhone.trim()].filter(Boolean).join(' · ') || 'Unknown',
      notes: s.notes.trim(),
    })),
    freight: {
      commodity: unknown(c.freight.commodity),
      weight: unknown(c.freight.totalWeightLbs, ' lbs'),
      pallets: unknown(c.freight.pallets),
      pieces: unknown(c.freight.pieces),
      equipment: EQUIPMENT_LABELS[c.loadBasics.equipmentRequired] ?? 'Unknown',
    },
    rules,
    tracking,
    reminders: [
      'Check the freight against the BOL BEFORE you sign: count, condition, and seal. Write any difference on the BOL.',
      'Never sign a clean POD if anything is short or damaged: write it on the POD first and call dispatch.',
      'Call dispatch right away if the address, time, weight, freight or instructions are different from this sheet.',
      'Drive only within your legal hours (HOS). If you cannot make the appointment legally, call dispatch: we will fix the plan.',
    ],
    weather: sheetWeather(load.routePlan ?? null),
  };
}

/** Short fingerprint of the sheet, to tell if the driver has the latest version. */
export function sheetFingerprint(sheet: DriverSheet): string {
  // The dispatcher's own phone is left out: changing it is not a load change.
  const { dispatcher, weather, ...rest } = sheet;
  void dispatcher;
  void weather;
  const text = JSON.stringify(rest);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export type SheetState =
  | { state: 'not_sent' }
  | { state: 'current'; version: SheetVersion; acknowledged: boolean }
  | { state: 'outdated'; version: SheetVersion };

export function sheetState(load: Pick<LoadFields, 'driverSheet'>, sheet: DriverSheet): SheetState {
  const log = load.driverSheet;
  const latest = log?.versions[log.versions.length - 1];
  if (!log || !latest) return { state: 'not_sent' };
  if (latest.fingerprint !== sheetFingerprint(sheet)) return { state: 'outdated', version: latest };
  return { state: 'current', version: latest, acknowledged: log.acknowledgedVersion === latest.version };
}

/** Plain text of the sheet, for a text message or email. */
export function sheetToText(sheet: DriverSheet, version: number | null): string {
  const lines: string[] = [
    `DISPATCH SHEET · Load ${sheet.loadNumber}${version ? ` · version ${version}` : ''}`,
    `Driver: ${sheet.driver.name} · Truck: ${sheet.truck}`,
    `Carrier: ${sheet.carrier.name} · ${sheet.carrier.phone} · after hours ${sheet.carrier.afterHours}`,
    `Dispatcher: ${sheet.dispatcher.name} · ${sheet.dispatcher.phone}`,
    `Broker: ${sheet.broker.name} · ${sheet.broker.contact} · ${sheet.broker.phone}`,
    '',
  ];
  for (const s of sheet.stops) {
    lines.push(`${s.number}. ${s.kind.toUpperCase()}: ${s.facility}`, `   ${s.address}`, `   ${s.time} · ${s.appointment}`, `   Ref: ${s.reference} · Contact: ${s.contact}`);
    if (s.notes) lines.push(`   Notes: ${s.notes}`);
    if (s.mapUrl) lines.push(`   Map: ${s.mapUrl}`);
  }
  lines.push('', `Freight: ${sheet.freight.commodity} · ${sheet.freight.weight} · pallets ${sheet.freight.pallets} · pieces ${sheet.freight.pieces} · ${sheet.freight.equipment}`);
  if (sheet.rules.length) lines.push('', 'SPECIAL RULES:', ...sheet.rules.map((r) => `- ${r}`));
  if (sheet.tracking.length) lines.push('', 'TRACKING:', ...sheet.tracking.map((r) => `- ${r}`));
  if (sheet.weather) {
    const w = sheet.weather;
    lines.push('', `ROUTE AND WEATHER (checked ${new Date(w.checkedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}):`, `Route checked: ${w.route}`);
    lines.push(...(w.warnings.length ? w.warnings.map((x) => `- ${x}`) : ['- No weather warnings on the route at the time of the check.']));
    lines.push(...w.advice.map((x) => `- ${x}`));
    lines.push('- Weather can change. A forecast does not mean the road is open or safe: check the state 511 / DOT site and drive to conditions.');
  }
  lines.push('', 'REMEMBER:', ...sheet.reminders.map((r) => `- ${r}`), '- If the weather or road is dangerous, stop in a safe place and call dispatch. No appointment is worth an accident.');
  return lines.join('\n');
}
