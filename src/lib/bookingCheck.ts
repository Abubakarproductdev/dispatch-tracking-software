/**
 * The booking checklist: carrier, broker and load, each check GREEN, YELLOW or RED.
 * Critical checks must be GREEN, or passed by an exception with a reason and the name of who allowed it,
 * before the load can be booked (the server checks the same list). Pure: no network.
 *
 * Authority, insurance and broker credit are checked BY THE DISPATCHER on the official sites:
 * this app has no FMCSA, insurance or credit connection, so it only records that the check was done.
 */
import { getCarrierSetup } from '@/lib/brokers';
import { daysUntil } from '@/lib/carrierReadiness';
import type { BrokerFields } from '@/types/broker';
import type { CarrierFields } from '@/types/carrier';
import type { DriverFields, TruckFields } from '@/types/fleet';
import type { CheckMark, CheckOverride, LoadFields } from '@/types/loadRecord';

export type Light = 'green' | 'yellow' | 'red';
export type CheckGroup = 'carrier' | 'broker' | 'load';

export const GROUP_LABELS: Record<CheckGroup, string> = { carrier: 'Carrier', broker: 'Broker', load: 'Load' };

export interface BookingCheckItem {
  id: string;
  group: CheckGroup;
  label: string;
  light: Light;
  /** What the app sees, in a few words. */
  detail: string;
  /** What to do to make it green. */
  fix: string;
  /** Must be green (or passed by an allowed exception) before booking. */
  critical: boolean;
  /** The load.checks id that turns it green when the dispatcher ticks "I checked it" (saves who and when). */
  manual: string | null;
  tick: CheckMark | null;
  override: CheckOverride | null;
  /** false: safety and legal checks that no exception can pass (authority, insurance, weight, hours). */
  overridable: boolean;
}

export interface BookingCheckInput {
  load: Pick<LoadFields, 'call' | 'checks' | 'hos' | 'bookingOverrides' | 'carrierId' | 'truckId' | 'driverId' | 'brokerName'>;
  carrier: CarrierFields | null;
  broker: BrokerFields | null;
  truck: TruckFields | null;
  driver: DriverFields | null;
  /** Local date YYYY-MM-DD. */
  today: string;
  /** UTC ms. */
  now: number;
}

/** Manual checks, saved in load.checks under these ids. */
export const MANUAL_CHECKS = {
  authority: 'bc.authority_verified',
  brokerCredit: 'bc.broker_credit',
  brokerAuthority: 'bc.broker_authority',
  permits: 'bc.permits',
} as const;

/** Safety and legal checks: they must be green. No exception can pass them. */
export const NO_EXCEPTION = new Set(['carrier.picked', 'carrier.numbers', 'carrier.authority', 'carrier.insurance', 'carrier.capacity', 'carrier.hours', 'broker.mc', 'carrier.equipment']);

const HOURS_FRESH_MS = 12 * 3_600_000;

export function buildBookingCheck(x: BookingCheckInput): BookingCheckItem[] {
  const { load, carrier, broker, truck, driver, today } = x;
  const c = load.call;
  const items: BookingCheckItem[] = [];
  const add = (item: Omit<BookingCheckItem, 'tick' | 'override' | 'manual' | 'overridable'> & { manual?: string }) => {
    const overridable = !NO_EXCEPTION.has(item.id);
    const tick = item.manual ? (load.checks[item.manual] ?? null) : null;
    items.push({
      ...item,
      manual: item.manual ?? null,
      light: tick ? 'green' : item.light,
      detail: tick ? `${item.detail} · Checked by ${tick.by || 'dispatcher'}` : item.detail,
      tick,
      overridable,
      override: overridable ? (load.bookingOverrides[item.id] ?? null) : null,
    });
  };
  const stops = c.stops ?? [];
  const lastStop = stops[stops.length - 1];
  const deliveryDate = lastStop?.date || today;
  const weight = c.freight.totalWeightLbs;
  const equipment = c.loadBasics.equipmentRequired;
  const reefer = equipment === 'reefer';
  const hazmat = c.loadBasics.hazmat === 'yes';

  // --- Carrier -------------------------------------------------------------
  if (!carrier) {
    add({ id: 'carrier.picked', group: 'carrier', label: 'Carrier picked', light: 'red', detail: 'No carrier on this load', fix: 'Pick the carrier and truck under Truck and driver.', critical: true });
  } else {
    const mc = carrier.mcNumber.trim();
    const dot = carrier.dotNumber.trim();
    add({
      id: 'carrier.numbers', group: 'carrier', label: 'MC and DOT numbers', critical: true,
      light: mc && dot ? 'green' : mc || dot ? 'yellow' : 'red',
      detail: mc || dot ? `MC ${mc || '—'} · DOT ${dot || '—'}` : 'No MC or DOT number saved',
      fix: 'Add them on the Carriers page.',
    });
    const checkedDays = carrier.authorityCheckedOn ? -daysUntil(carrier.authorityCheckedOn, today) : null;
    add({
      id: 'carrier.authority', group: 'carrier', label: 'Authority active (checked by you)', critical: true, manual: MANUAL_CHECKS.authority,
      light: carrier.authorityResult === 'inactive' ? 'red' : carrier.authorityResult === 'active' && checkedDays !== null && checkedDays <= 30 ? 'green' : carrier.authorityResult === 'active' ? 'yellow' : 'red',
      detail:
        carrier.authorityResult === 'inactive' ? 'Marked NOT active'
        : carrier.authorityResult === 'active' ? `Active when checked${checkedDays !== null ? ` ${checkedDays} day${checkedDays === 1 ? '' : 's'} ago` : ''}`
        : 'Not checked yet',
      fix: 'Look the carrier up on the FMCSA website (SAFER / Licensing & Insurance) today and tick when it shows active.',
    });
    const coi = carrier.documents.coi;
    const coiDays = coi?.expiresOn ? daysUntil(coi.expiresOn, today) : null;
    const coversTrip = coi?.expiresOn ? coi.expiresOn >= deliveryDate : false;
    const coiOnFile = coi && (coi.status === 'received' || coi.status === 'checked');
    add({
      id: 'carrier.insurance', group: 'carrier', label: 'Insurance valid for the whole trip', critical: true,
      light: !coiOnFile || coiDays === null || !coversTrip ? 'red' : coiDays <= 14 ? 'yellow' : 'green',
      detail: !coiOnFile ? 'No insurance certificate on file' : coi.expiresOn ? `Expires ${coi.expiresOn}${coiDays !== null && coiDays <= 14 ? ` (in ${coiDays} days)` : ''}${coversTrip ? '' : ', before delivery'}` : 'Expiry date not written down',
      fix: 'Get a current certificate of insurance from the carrier’s agent and save it with its expiry date.',
    });
  }

  if (!truck) {
    add({ id: 'carrier.equipment', group: 'carrier', label: 'Right trailer', light: 'red', detail: 'No truck picked', fix: 'Pick the truck under Truck and driver.', critical: true });
  } else {
    add({
      id: 'carrier.equipment', group: 'carrier', label: 'Right trailer', critical: true,
      light: truck.equipment === equipment ? 'green' : 'red',
      detail: truck.equipment === equipment ? `Unit ${truck.unitNumber || '?'} matches` : `Load needs ${equipment.replace('_', ' ')}, truck is ${truck.equipment.replace('_', ' ')}`,
      fix: 'Use a truck with the trailer the load needs.',
    });
    const over = weight !== null && truck.maxPayloadLbs !== null && weight > truck.maxPayloadLbs;
    const reeferOk = !reefer || (truck.reeferTempMinF !== null && truck.reeferTempMaxF !== null && (c.loadBasics.reeferTempMinF ?? Infinity) >= truck.reeferTempMinF && (c.loadBasics.reeferTempMaxF ?? -Infinity) <= truck.reeferTempMaxF);
    add({
      id: 'carrier.capacity', group: 'carrier', label: 'Truck and trailer can carry it', critical: true,
      light: over || !reeferOk ? 'red' : weight === null || truck.maxPayloadLbs === null ? 'yellow' : 'green',
      detail: over
        ? `${weight?.toLocaleString('en-US')} lbs is over the truck’s ${truck.maxPayloadLbs?.toLocaleString('en-US')} lbs`
        : !reeferOk ? 'Reefer range does not cover the load’s temperature'
        : weight === null || truck.maxPayloadLbs === null ? 'Weight or the truck’s payload is unknown'
        : `${weight.toLocaleString('en-US')} of ${truck.maxPayloadLbs.toLocaleString('en-US')} lbs`,
      fix: 'Write down the freight weight and the truck’s payload. Never book a load over the truck’s limit.',
    });
  }

  const truckFree = truck ? truck.status === 'available' || truck.status === 'on_load' : false;
  add({
    id: 'carrier.driver', group: 'carrier', label: 'Driver available for the trip', critical: true,
    light: truck?.status === 'out_of_service' ? 'red' : driver ? (driver.status === 'off_duty' ? 'yellow' : 'green') : truckFree ? 'yellow' : 'red',
    detail: truck?.status === 'out_of_service' ? 'Truck is out of service' : driver ? `${driver.name}${driver.status === 'off_duty' ? ' (off duty now)' : ''}` : 'No driver confirmed yet',
    fix: 'Confirm with the carrier who drives and that they are free for the whole trip.',
  });
  const hosFresh = load.hos && x.now - Date.parse(load.hos.at) < HOURS_FRESH_MS;
  add({
    id: 'carrier.hours', group: 'carrier', label: 'Legal driving hours left', critical: true,
    light: !load.hos ? 'yellow' : (load.hos.driveHoursLeft ?? 11) <= 1 || (load.hos.dutyHoursLeft ?? 14) <= 1 ? 'red' : hosFresh ? 'green' : 'yellow',
    detail: load.hos ? `${load.hos.driveHoursLeft ?? '?'} h driving, ${load.hos.dutyHoursLeft ?? '?'} h on duty, ${load.hos.cycleHoursLeft ?? '?'} h week${hosFresh ? '' : ' (more than 12 hours old)'}` : 'Not asked yet',
    fix: 'Ask the driver to read the hours from the ELD and write them in “Driver’s hours”. Never plan past them.',
  });
  const special = [hazmat && 'hazmat', c.loadBasics.highValueOrSpecial === 'yes' && 'high value / special', c.terms?.restrictions?.trim()].filter(Boolean) as string[];
  add({
    id: 'carrier.permits', group: 'carrier', label: 'Special permits and requirements', critical: special.length > 0, manual: special.length ? MANUAL_CHECKS.permits : undefined,
    light: special.length === 0 ? 'green' : hazmat && carrier && !carrier.haulsHazmat ? 'red' : 'yellow',
    detail: special.length ? `Needs: ${special.join(', ')}${hazmat && carrier && !carrier.haulsHazmat ? '. Carrier is not set up for hazmat' : ''}` : 'Nothing special on this load',
    fix: 'Check the permits, endorsements and equipment this load needs with the carrier, then tick.',
  });

  // --- Broker --------------------------------------------------------------
  const brokerName = broker?.companyName || c.broker.companyName || load.brokerName;
  add({
    id: 'broker.company', group: 'broker', label: 'Broker company', critical: true,
    light: broker ? 'green' : brokerName.trim() ? 'yellow' : 'red',
    detail: broker ? broker.companyName : brokerName.trim() ? `${brokerName} (not saved on the Brokers page)` : 'No broker name',
    fix: 'Save the broker on the Brokers page and link it to this load.',
  });
  const brokerMc = (broker?.mcNumber || c.broker.mcNumber).trim();
  add({
    id: 'broker.mc', group: 'broker', label: 'Broker MC and authority (checked by you)', critical: true, manual: MANUAL_CHECKS.brokerAuthority,
    light: !brokerMc ? 'red' : broker?.authorityResult === 'active' || c.broker.verified ? 'green' : broker?.authorityResult === 'inactive' ? 'red' : 'yellow',
    detail: brokerMc ? `MC ${brokerMc}${broker?.authorityResult === 'active' || c.broker.verified ? ', broker authority active' : broker?.authorityResult === 'inactive' ? ', NOT active' : ', authority not checked'}` : 'No MC number',
    fix: 'Look up the broker’s MC on the FMCSA website: it must have active broker authority. Then tick.',
  });
  const phone = c.broker.phone.trim() || broker?.mainPhone.trim() || broker?.contacts.find((p) => p.phone.trim())?.phone || '';
  const email = c.broker.email.trim() || broker?.mainEmail.trim() || '';
  add({
    id: 'broker.contact', group: 'broker', label: 'Contact details', critical: true,
    light: phone && email ? 'green' : phone || email ? 'yellow' : 'red',
    detail: [c.broker.contactName.trim(), phone, email].filter(Boolean).join(' · ') || 'No phone or email',
    fix: 'Get the agent’s name, a direct phone and an email for this load.',
  });
  const days = broker?.paymentTermsDays ?? c.terms?.paymentTermsDays ?? null;
  add({
    id: 'broker.terms', group: 'broker', label: 'Payment terms', critical: false,
    light: days !== null ? 'green' : 'yellow',
    detail: days !== null ? `${days} days${broker?.quickPay === 'yes' || c.terms?.quickPay === 'yes' ? ', quick pay offered' : ''}` : 'Not asked yet',
    fix: 'Ask how many days to pay, and whether quick pay is offered and its fee.',
  });
  add({
    id: 'broker.credit', group: 'broker', label: 'Credit and payment history (checked by you)', critical: true, manual: MANUAL_CHECKS.brokerCredit,
    light: 'yellow',
    detail: 'Not checked yet',
    fix: 'Check the broker’s credit and days-to-pay with your factoring company or credit service, then tick. Do not book with a broker your factoring company will not buy.',
  });
  const packetNeeded = c.terms?.packetRequired !== 'no';
  const packet = broker && load.carrierId ? getCarrierSetup(broker, load.carrierId).status : null;
  add({
    id: 'broker.packet', group: 'broker', label: 'Carrier packet', critical: packetNeeded,
    light: !packetNeeded || packet === 'approved' ? 'green' : packet === 'sent' ? 'yellow' : 'red',
    detail: !packetNeeded ? 'Broker said no packet needed' : packet ? { not_sent: 'Not sent yet', sent: 'Sent, waiting for approval', approved: 'Approved', rejected: 'Rejected by the broker' }[packet] : 'Broker or carrier missing',
    fix: 'Fill in and send the broker’s carrier packet, then wait for approval (Steps → Carrier packet).',
  });

  // --- Load ----------------------------------------------------------------
  const noAddress = stops.filter((s) => !s.city.trim() || !s.state.trim());
  const noStreet = stops.filter((s) => !s.streetAddress.trim());
  add({
    id: 'load.addresses', group: 'load', label: 'Pickup and delivery addresses', critical: true,
    light: !stops.length || noAddress.length ? 'red' : noStreet.length ? 'yellow' : 'green',
    detail: !stops.length ? 'No stops' : noAddress.length ? `${noAddress.length} stop(s) without city and state` : noStreet.length ? `${noStreet.length} stop(s) without a street address` : `${stops.length} full address${stops.length === 1 ? '' : 'es'}`,
    fix: 'Get the full street address for every stop.',
  });
  const noTime = stops.filter((s) => !s.date || (!s.startTime && s.fcfs !== 'yes'));
  const unconfirmed = stops.filter((s) => s.appointmentRequired === 'yes' && s.appointmentConfirmed !== 'yes');
  add({
    id: 'load.times', group: 'load', label: 'Appointment times', critical: true,
    light: !stops.length || noTime.length ? 'red' : unconfirmed.length ? 'yellow' : 'green',
    detail: noTime.length ? `${noTime.length} stop(s) without a date and time` : unconfirmed.length ? `${unconfirmed.length} appointment(s) not confirmed` : 'Every stop has a time',
    fix: 'Get the date, time and appointment number for every stop.',
  });
  add({
    id: 'load.commodity', group: 'load', label: 'Commodity', critical: true,
    light: c.freight.commodity.trim() ? 'green' : 'red',
    detail: c.freight.commodity.trim() || 'Not written down',
    fix: 'Ask exactly what the freight is.',
  });
  add({
    id: 'load.weight', group: 'load', label: 'Weight and size', critical: true,
    light: weight === null || weight <= 0 ? 'red' : c.freight.pallets === null && c.freight.pieces === null && !c.freight.dimensions.length ? 'yellow' : 'green',
    detail: weight ? `${weight.toLocaleString('en-US')} lbs${c.freight.pallets ? `, ${c.freight.pallets} pallets` : ''}${c.freight.pieces ? `, ${c.freight.pieces} pieces` : ''}` : 'Weight unknown',
    fix: 'Get the weight, and the pallet or piece count and size.',
  });
  add({
    id: 'load.trailer', group: 'load', label: 'Trailer requirements', critical: false,
    light: equipment && equipment !== 'other' ? 'green' : 'yellow',
    detail: `${equipment.replace('_', ' ')}${c.loadBasics.requiredLengthFeet ? `, ${c.loadBasics.requiredLengthFeet} ft` : ''}`,
    fix: 'Write down the trailer type and length the load needs, and straps, load bars or tarps.',
  });
  add({
    id: 'load.temperature', group: 'load', label: 'Temperature', critical: reefer,
    light: !reefer ? 'green' : c.loadBasics.reeferTempMinF !== null && c.loadBasics.reeferTempMaxF !== null ? (c.loadBasics.reeferMode === 'unknown' ? 'yellow' : 'green') : 'red',
    detail: !reefer ? 'Not a temperature load' : c.loadBasics.reeferTempMinF !== null ? `${c.loadBasics.reeferTempMinF}–${c.loadBasics.reeferTempMaxF} °F, ${c.loadBasics.reeferMode === 'unknown' ? 'mode unknown' : c.loadBasics.reeferMode}` : 'Temperature not written down',
    fix: 'Get the set point, the range and continuous or cycle mode.',
  });
  add({
    id: 'load.stops', group: 'load', label: 'Number of stops', critical: false,
    light: stops.length > 2 && c.accessorials.extra_stop?.applies !== 'yes' ? 'yellow' : 'green',
    detail: `${stops.length} stop${stops.length === 1 ? '' : 's'}${stops.length > 2 ? (c.accessorials.extra_stop?.applies === 'yes' ? ', extra stop pay agreed' : ', extra stop pay not agreed') : ''}`,
    fix: 'Agree pay for every extra stop.',
  });
  add({
    id: 'load.loading', group: 'load', label: 'Loading and unloading', critical: false,
    light: c.lumper.expected === 'unknown' ? 'yellow' : 'green',
    detail: `${stops.map((s) => s.loadingMethod.replace('_', ' ')).join(' / ') || 'No stops'} · lumper ${c.lumper.expected === 'yes' ? 'expected' : c.lumper.expected === 'no' ? 'not expected' : 'unknown'}`,
    fix: 'Ask if it is live or drop, who loads and unloads, and who pays a lumper.',
  });
  add({
    id: 'load.tracking', group: 'load', label: 'Tracking requirements', critical: false,
    light: c.tracking.appRequired === 'unknown' ? 'yellow' : 'green',
    detail: c.tracking.appRequired === 'yes' ? `App: ${c.tracking.appName || 'name?'}${c.tracking.checkCallFrequency ? `, check calls ${c.tracking.checkCallFrequency}` : ''}` : c.tracking.appRequired === 'no' ? `No app${c.tracking.checkCallFrequency ? `, check calls ${c.tracking.checkCallFrequency}` : ''}` : 'Not asked yet',
    fix: 'Ask if a tracking app is required (and which), and how often to update.',
  });
  return items;
}

export interface BookingCheckSummary {
  green: number;
  yellow: number;
  red: number;
  /** Critical checks that are not green and have no allowed exception. Booking waits for these. */
  blocking: BookingCheckItem[];
}

export function summarize(items: BookingCheckItem[]): BookingCheckSummary {
  return {
    green: items.filter((i) => i.light === 'green').length,
    yellow: items.filter((i) => i.light === 'yellow').length,
    red: items.filter((i) => i.light === 'red').length,
    blocking: items.filter((i) => i.critical && i.light !== 'green' && !i.override),
  };
}

/** Checks the older booking lock already covers, so they are not listed twice. */
const COVERED = new Set(['carrier.picked', 'broker.packet']);

/** Blockers for "Booked", in the shape the booking lock uses. */
export function bookingCheckBlockers(items: BookingCheckItem[]): { id: string; text: string }[] {
  return summarize(items)
    .blocking.filter((i) => !COVERED.has(i.id))
    .map((i) => ({ id: `block.check.${i.id}`, text: `${GROUP_LABELS[i.group]} check “${i.label}” is ${i.light.toUpperCase()}: ${i.detail}` }));
}
