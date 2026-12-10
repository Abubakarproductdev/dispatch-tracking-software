import type { LoadDraft, TruckProfile } from '@/types/load';
import { EQUIPMENT_LABELS } from './defaults';

export interface CompatibilityIssue {
  id: string;
  severity: 'error' | 'warning';
  field: string;
  message: string;
}

export function checkTruckCompatibility(
  draft: LoadDraft,
  truck: TruckProfile | null
): CompatibilityIssue[] {
  if (!truck) {
    return [
      {
        id: 'no-truck',
        severity: 'error',
        field: 'Truck Profile',
        message: 'No truck profile selected. Select a carrier/truck to verify compatibility.',
      },
    ];
  }

  const issues: CompatibilityIssue[] = [];

  // 1. Equipment mismatch
  if (draft.loadBasics.equipmentRequired !== truck.equipment) {
    issues.push({
      id: 'equipment-mismatch',
      severity: 'error',
      field: 'Equipment',
      message: `Load requires ${EQUIPMENT_LABELS[draft.loadBasics.equipmentRequired]}, but selected truck is ${EQUIPMENT_LABELS[truck.equipment]}.`,
    });
  }

  // 2. Trailer / truck length check
  if (
    draft.loadBasics.requiredLengthFeet !== null &&
    truck.lengthFeet !== null &&
    draft.loadBasics.requiredLengthFeet > truck.lengthFeet
  ) {
    issues.push({
      id: 'length-exceeded',
      severity: 'error',
      field: 'Length',
      message: `Load requires ${draft.loadBasics.requiredLengthFeet} ft, exceeding truck's ${truck.lengthFeet} ft length.`,
    });
  }

  // 3. Weight vs stated max payload
  if (
    draft.freight.totalWeightLbs !== null &&
    truck.maxPayloadLbs !== null &&
    draft.freight.totalWeightLbs > truck.maxPayloadLbs
  ) {
    issues.push({
      id: 'weight-exceeded',
      severity: 'error',
      field: 'Payload Weight',
      message: `Freight weight (${draft.freight.totalWeightLbs.toLocaleString()} lbs) exceeds truck's stated max payload (${truck.maxPayloadLbs.toLocaleString()} lbs).`,
    });
  }

  // 4. Pallet count vs pallet spaces
  if (
    draft.freight.pallets !== null &&
    truck.palletSpaces !== null &&
    draft.freight.pallets > truck.palletSpaces &&
    draft.freight.stackable !== 'yes'
  ) {
    issues.push({
      id: 'pallets-exceeded',
      severity: 'warning',
      field: 'Pallet Count',
      message: `${draft.freight.pallets} pallets entered vs ${truck.palletSpaces} floor spaces on truck (confirm if stackable).`,
    });
  }

  // 5. Freight item dimensions vs truck interior dimensions
  if (!draft.freight.dimensionsNotProvided) {
    for (const dim of draft.freight.dimensions) {
      if (
        dim.lengthIn !== null &&
        truck.interiorLengthIn !== null &&
        dim.lengthIn > truck.interiorLengthIn
      ) {
        issues.push({
          id: `dim-len-${dim.id}`,
          severity: 'error',
          field: 'Dimensions',
          message: `${dim.label || 'Item'} length (${dim.lengthIn}") exceeds truck interior length (${truck.interiorLengthIn}").`,
        });
      }
      if (
        dim.widthIn !== null &&
        truck.interiorWidthIn !== null &&
        dim.widthIn > truck.interiorWidthIn
      ) {
        issues.push({
          id: `dim-wid-${dim.id}`,
          severity: 'error',
          field: 'Dimensions',
          message: `${dim.label || 'Item'} width (${dim.widthIn}") exceeds truck interior width (${truck.interiorWidthIn}").`,
        });
      }
      if (
        dim.heightIn !== null &&
        truck.interiorHeightIn !== null &&
        dim.heightIn > truck.interiorHeightIn
      ) {
        issues.push({
          id: `dim-hgt-${dim.id}`,
          severity: 'error',
          field: 'Dimensions',
          message: `${dim.label || 'Item'} height (${dim.heightIn}") exceeds truck interior/door height (${truck.interiorHeightIn}").`,
        });
      }
    }
  }

  // 6. Hazmat capability
  if (draft.loadBasics.hazmat === 'yes' && !truck.hazmatCertified) {
    issues.push({
      id: 'hazmat-mismatch',
      severity: 'error',
      field: 'Hazmat',
      message: 'Load is marked Hazmat, but selected truck profile is not marked Hazmat-certified.',
    });
  }

  // 7. Reefer temperature range
  if (draft.loadBasics.equipmentRequired === 'reefer' && truck.equipment === 'reefer') {
    if (
      draft.loadBasics.reeferTempMinF !== null &&
      truck.reeferTempMinF !== null &&
      draft.loadBasics.reeferTempMinF < truck.reeferTempMinF
    ) {
      issues.push({
        id: 'reefer-min-temp',
        severity: 'error',
        field: 'Reefer Temp',
        message: `Required min temp (${draft.loadBasics.reeferTempMinF}°F) is colder than truck capability (${truck.reeferTempMinF}°F).`,
      });
    }
    if (
      draft.loadBasics.reeferTempMaxF !== null &&
      truck.reeferTempMaxF !== null &&
      draft.loadBasics.reeferTempMaxF > truck.reeferTempMaxF
    ) {
      issues.push({
        id: 'reefer-max-temp',
        severity: 'error',
        field: 'Reefer Temp',
        message: `Required max temp (${draft.loadBasics.reeferTempMaxF}°F) is above truck range (${truck.reeferTempMaxF}°F).`,
      });
    }
  }

  // 8. Accessories: liftgate, pallet jack, straps, tarps/chains
  if (draft.loadingChecklist.liftgateRequired === 'yes' && !truck.hasLiftgate) {
    issues.push({
      id: 'liftgate-missing',
      severity: 'error',
      field: 'Liftgate',
      message: 'Load requires a liftgate, but selected truck profile does not have a liftgate.',
    });
  }

  if (draft.loadingChecklist.palletJackRequired === 'yes' && !truck.hasPalletJack) {
    issues.push({
      id: 'pallet-jack-missing',
      severity: 'error',
      field: 'Pallet Jack',
      message: 'Load requires a pallet jack, but selected truck profile does not have one.',
    });
  }

  if (
    draft.loadingChecklist.strapsOrLoadBarsRequired === 'yes' &&
    !truck.hasStrapsOrLoadBars
  ) {
    issues.push({
      id: 'straps-missing',
      severity: 'warning',
      field: 'Securement',
      message: 'Load requires straps/load bars, which are not listed on the selected truck profile.',
    });
  }

  if (
    (draft.loadingChecklist.tarpsRequired === 'yes' ||
      draft.loadingChecklist.chainsOrBindersRequired === 'yes') &&
    !truck.hasTarpsAndChains
  ) {
    issues.push({
      id: 'tarps-chains-missing',
      severity: 'error',
      field: 'Flatbed Securement',
      message: 'Load requires tarps/chains, but selected truck profile does not list tarps & chains.',
    });
  }

  return issues;
}
