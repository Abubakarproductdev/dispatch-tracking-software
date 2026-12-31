/** What a truck can have on board. The names are saved, so do not rename them. */
import type { EquipmentType } from '@/types/load';

const COMMON = ['Liftgate', 'Pallet jack', 'Electric pallet jack', 'Straps', 'Load bars', 'E-track', 'Moving blankets', 'Hand truck'];
const OPEN = ['Straps', 'Chains', 'Binders', 'Tarps', 'Edge protectors', 'Coil racks', 'Dunnage', 'Ramps'];
const BY_TRAILER: Record<EquipmentType, string[]> = {
  box_truck: [...COMMON, 'Ramps', 'Roll-up door'],
  dry_van: ['Pallet jack', 'Load bars', 'Straps', 'E-track', 'Liftgate', 'Swing doors', 'Roll-up door'],
  reefer: ['Pallet jack', 'Load bars', 'Straps', 'E-track', 'Liftgate', 'Temperature download'],
  flatbed: OPEN,
  step_deck: OPEN,
  power_only: ['Straps', 'Chains', 'Binders', 'Load bars'],
  sprinter_van: ['Straps', 'Moving blankets', 'E-track', 'Hand truck'],
  other: [...new Set([...COMMON, ...OPEN, 'Winch'])],
};

/** The gear to ask about for this trailer, plus anything already answered. */
export const gearFor = (equipment: EquipmentType, answered: Record<string, string>): string[] =>
  [...new Set([...BY_TRAILER[equipment], ...Object.keys(answered).filter((g) => answered[g] !== 'unknown')])];
