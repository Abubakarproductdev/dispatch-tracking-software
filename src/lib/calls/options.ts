/** Choice lists shared by the call scripts and the carrier / truck forms. */
import type { CallField } from './engine';
import { list, str } from './engine';
import type { CallData } from '@/types/call';

const opts = (values: string[]) => values.map((v) => ({ value: v, label: v }));

export const TRUCK_TYPES = opts(['Sleeper tractor', 'Day cab tractor', 'Straight / box truck', 'Pickup (hotshot)', 'Cargo van', 'Other']);
export const TRAILER_TYPES = [
  { value: 'dry_van', label: 'Dry van' },
  { value: 'reefer', label: 'Reefer' },
  { value: 'flatbed', label: 'Flatbed' },
  { value: 'step_deck', label: 'Step deck' },
  { value: 'power_only', label: 'Power only (no trailer)' },
  { value: 'box_truck', label: 'Box truck (no trailer)' },
  { value: 'sprinter_van', label: 'Sprinter / cargo van' },
  { value: 'other', label: 'Other' },
];
export const AUTHORITY_AGES = opts(['Less than 3 months', '3 to 6 months', '6 to 12 months', '1 to 2 years', 'More than 2 years']);
export const HAUL_LENGTHS = opts(['Local', 'Regional', 'Long distance (OTR)']);
export const FINDS_LOADS = opts(['Load boards (DAT, Truckstop…)', 'Direct brokers', 'Direct shippers', 'Dispatcher', 'Company they are leased to', 'Other']);
export const COMM_PREFERENCES = [
  { value: 'call', label: 'Phone call' },
  { value: 'text', label: 'Text' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'email', label: 'Email' },
];
export const LOADED_OPTIONS = [
  { value: 'empty', label: 'Empty' },
  { value: 'loaded', label: 'Loaded' },
];
export const YES_NO = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

/** Securement and handling equipment that makes sense for each trailer. */
export const EQUIPMENT_BY_TRAILER: Record<string, string[]> = {
  flatbed: ['Straps', 'Chains', 'Binders', 'Tarps', 'Edge protectors', 'Coil racks', 'Dunnage'],
  step_deck: ['Straps', 'Chains', 'Binders', 'Tarps', 'Edge protectors', 'Ramps', 'Dunnage'],
  dry_van: ['Load bars', 'Straps', 'E-track', 'Pallet jack', 'Liftgate', 'Swing doors', 'Roll-up door'],
  reefer: ['Load bars', 'Straps', 'E-track', 'Pallet jack', 'Temperature download'],
  box_truck: ['Liftgate', 'Pallet jack', 'Straps', 'Load bars', 'E-track', 'Moving blankets'],
  sprinter_van: ['Straps', 'Moving blankets', 'E-track', 'Hand truck'],
  power_only: ['Straps', 'Chains', 'Binders', 'Load bars'],
  other: ['Straps', 'Chains', 'Binders', 'Tarps', 'Ramps', 'Load bars', 'Edge protectors', 'Winch'],
};

const isReefer = (d: CallData) => str(d, 'trailerType') === 'reefer';

/** Size and weight questions, only the ones that make sense for the trailer. */
export const SIZE_FIELDS: CallField[] = [
  { key: 'lengthFeet', label: 'Length', type: 'number', unit: 'ft', showIf: (d) => str(d, 'trailerType') !== 'power_only' },
  { key: 'maxPayloadLbs', label: 'Most weight', type: 'number', unit: 'lbs' },
  { key: 'palletSpaces', label: 'Pallet spaces', type: 'number', showIf: (d) => hasBox(d) },
  { key: 'reeferTempMinF', label: 'Coldest', type: 'number', unit: '°F', showIf: isReefer },
  { key: 'reeferTempMaxF', label: 'Warmest', type: 'number', unit: '°F', showIf: isReefer },
];

const hasBox = (d: CallData) => ['dry_van', 'reefer', 'box_truck', 'sprinter_van'].includes(str(d, 'trailerType'));

/** Inside size, only for a closed trailer or box. */
export const INSIDE_FIELDS: CallField[] = [
  { key: 'interiorWidthIn', label: 'Inside width', type: 'number', unit: 'in', showIf: hasBox },
  { key: 'interiorHeightIn', label: 'Inside height', type: 'number', unit: 'in', showIf: hasBox },
];

export const EQUIPMENT_FIELD: CallField = { key: 'equipmentList', label: 'What do you carry?', type: 'multi', options: [] };

/** The choices for a field. The equipment question only lists what fits the trailer. */
export function fieldOptions(field: CallField, d: CallData): { value: string; label: string }[] {
  if (field.key !== 'equipmentList') return field.options ?? [];
  const base = EQUIPMENT_BY_TRAILER[str(d, 'trailerType')] ?? EQUIPMENT_BY_TRAILER.other;
  const extra = list(d, 'equipmentList').filter((v) => !base.includes(v));
  return [...base, ...extra].map((v) => ({ value: v, label: v }));
}

export const labelOf = (options: { value: string; label: string }[], value: string): string => options.find((o) => o.value === value)?.label ?? value;
