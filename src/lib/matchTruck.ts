/** Does this truck fit this load? Compared again after every detail that is typed. Pure. */
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import type { Carrier } from '@/types/carrier';
import type { DriverFields, TruckFields } from '@/types/fleet';
import type { EquipmentType, YesNoUnknown } from '@/types/load';
import type { LoadFields } from '@/types/loadRecord';

export interface MatchItem {
  id: string;
  label: string;
  /** bad = it does not fit. check = it may not fit. unknown = somebody has to tell. */
  state: 'ok' | 'bad' | 'check' | 'unknown';
  text: string;
  /** Who can answer an unknown. */
  ask?: 'broker' | 'carrier';
}

const CLOSED: EquipmentType[] = ['box_truck', 'dry_van', 'reefer', 'sprinter_van'];
const number = (n: number) => n.toLocaleString('en-US');

export function matchTruck(load: Pick<LoadFields, 'call' | 'flow'>, truck: TruckFields | null, driver: DriverFields | null, carrier: Pick<Carrier, 'insurance'> | null): MatchItem[] {
  const { loadBasics: b, freight: f, loadingChecklist: need } = load.call;
  const out: MatchItem[] = [];
  const add = (id: string, label: string, state: MatchItem['state'], text: string, ask?: MatchItem['ask']) => out.push({ id, label, state, text, ...(ask ? { ask } : {}) });
  /** Both numbers known → compare. One missing → say which. */
  const size = (id: string, label: string, needed: number | null, has: number | null, unit: string) => {
    const say = (n: number) => `${number(n)}${unit ? ` ${unit}` : ''}`;
    if (needed === null) return add(id, label, 'unknown', has === null ? 'Not known for the load or the truck' : `Truck: ${say(has)}. The load is unknown`, 'broker');
    if (has === null) return add(id, label, 'unknown', `The load needs ${say(needed)}. The truck is unknown`, 'carrier');
    add(id, label, needed > has ? 'bad' : 'ok', needed > has ? `The load needs ${say(needed)}, the truck has ${say(has)}` : `${say(needed)} fits in ${say(has)}`);
  };

  // Truck type
  const has = truck?.equipment ?? null;
  const wants = b.equipmentRequired;
  if (!wants || !has) add('type', 'Truck type', 'unknown', wants ? `The load needs a ${EQUIPMENT_LABELS[wants]}. The truck is unknown` : 'The broker did not say which truck is needed', wants ? 'carrier' : 'broker');
  else if (wants === has) add('type', 'Truck type', 'ok', `${EQUIPMENT_LABELS[has]}, as asked`);
  else if (wants === 'other' || has === 'other') add('type', 'Truck type', 'check', wants === 'other' ? 'The broker wants a special truck. Ask which one' : `The load needs a ${EQUIPMENT_LABELS[wants]}. Your truck type is saved as “Other”`);
  else if (wants === 'dry_van' && has === 'reefer') add('type', 'Truck type', 'check', 'The broker wants a dry van, you have a reefer. Ask if a reefer is OK');
  else if (wants === 'flatbed' && has === 'step_deck') add('type', 'Truck type', 'check', 'The broker wants a flatbed, you have a step deck. Ask if that is OK');
  else if (wants === 'dry_van' && has === 'box_truck') add('type', 'Truck type', 'check', 'The broker wants a dry van, you have a box truck. Ask if that is OK');
  else add('type', 'Truck type', 'bad', `The broker wants a ${EQUIPMENT_LABELS[wants]}, you have a ${EQUIPMENT_LABELS[has]}`);

  if (has !== 'power_only') size('length', 'Length', b.requiredLengthFeet, truck?.lengthFeet ?? null, 'ft');
  size('weight', 'Weight', f.totalWeightLbs, truck?.maxPayloadLbs ?? null, 'lbs');
  if (!has || CLOSED.includes(has)) size('pallets', 'Pallets', f.pallets, truck?.palletSpaces ?? null, '');

  // Equipment on board
  const gear = (id: string, label: string, asked: YesNoUnknown, names: string[]) => {
    if (asked === 'no') return add(id, label, 'ok', 'Not needed');
    const answers = names.map((n) => truck?.gear[n] ?? 'unknown');
    // "No pallet jack" also means no electric one, unless that one was answered with yes.
    const own: YesNoUnknown = answers.includes('yes') ? 'yes' : answers.every((a) => a === 'no') || (names[0] === 'Pallet jack' && answers[0] === 'no') ? 'no' : 'unknown';
    if (asked === 'unknown') return add(id, label, 'unknown', own === 'yes' ? 'On the truck. Ask if it is needed' : own === 'no' ? 'Not on the truck. Ask if it is needed' : 'Ask if it is needed', 'broker');
    if (own === 'yes') return add(id, label, 'ok', 'Needed, and on the truck');
    if (own === 'no') return add(id, label, 'bad', 'Needed, but not on the truck');
    add(id, label, 'unknown', 'Needed. Ask the carrier if it is on the truck', 'carrier');
  };
  if (!has || CLOSED.includes(has)) {
    gear('palletJack', 'Pallet jack', need.palletJackRequired, ['Pallet jack', 'Electric pallet jack']);
    gear('liftgate', 'Liftgate', need.liftgateRequired, ['Liftgate']);
  }
  gear('straps', 'Straps or load bars', need.strapsOrLoadBarsRequired, ['Straps', 'Load bars']);
  if (!has || !CLOSED.includes(has)) {
    gear('tarps', 'Tarps', need.tarpsRequired, ['Tarps']);
    gear('chains', 'Chains and binders', need.chainsOrBindersRequired, ['Chains']);
  }

  // Cold
  if (b.reeferTempMinF !== null || b.reeferTempMaxF !== null) {
    const [low, high] = [b.reeferTempMinF ?? b.reeferTempMaxF!, b.reeferTempMaxF ?? b.reeferTempMinF!];
    const wanted = low === high ? `${low} °F` : `${low} to ${high} °F`;
    if (has && has !== 'reefer') add('temp', 'Temperature', 'bad', `Needs ${wanted}, and the truck is not a reefer`);
    else if (!truck || truck.reeferTempMinF === null || truck.reeferTempMaxF === null) add('temp', 'Temperature', 'unknown', `Needs ${wanted}. The range of the reefer is unknown`, 'carrier');
    else add('temp', 'Temperature', low < truck.reeferTempMinF || high > truck.reeferTempMaxF ? 'bad' : 'ok', `Needs ${wanted}, the reefer holds ${truck.reeferTempMinF} to ${truck.reeferTempMaxF} °F`);
  } else if (wants === 'reefer') add('temp', 'Temperature', 'unknown', 'Reefer load without a temperature', 'broker');

  // Hazmat, by hand, value
  if (b.hazmat === 'yes') add('hazmat', 'Hazmat', driver?.hazmatEndorsement ? 'ok' : 'check', driver?.hazmatEndorsement ? 'The driver has the hazmat endorsement' : 'Hazmat load. No hazmat endorsement is saved for the driver');
  if (need.driverMustLoadUnload === 'yes' || need.driverAssistRequired === 'yes') {
    const ok = driver?.preferences.touchFreight ?? 'unknown';
    add('byHand', 'Loading by hand', ok === 'yes' ? 'ok' : ok === 'no' ? 'bad' : 'unknown', ok === 'yes' ? 'The driver helps with loading' : ok === 'no' ? 'The driver must help, but does not want to' : 'The driver must help. Ask the driver first', ok === 'unknown' ? 'carrier' : undefined);
  }
  const value = Number(load.flow?.answers.cargoValue?.replace(/[$,\s]/g, '') || NaN);
  if (Number.isFinite(value)) {
    const cover = carrier?.insurance.cargo ?? null;
    add('value', 'Cargo insurance', cover === null ? 'unknown' : value > cover ? 'bad' : 'ok', cover === null ? `Goods worth $${number(value)}. The carrier’s cargo insurance is unknown` : `Goods worth $${number(value)}, insured for $${number(cover)}`, cover === null ? 'carrier' : undefined);
  }
  return out;
}

export type MatchVerdict = 'fits' | 'check' | 'no' | 'unknown';
export function matchVerdict(items: MatchItem[]): MatchVerdict {
  if (items.some((i) => i.state === 'bad')) return 'no';
  if (items.some((i) => i.state === 'check')) return 'check';
  // The three that decide it.
  return ['type', 'weight', 'length'].every((id) => items.find((i) => i.id === id)?.state !== 'unknown') ? 'fits' : 'unknown';
}
