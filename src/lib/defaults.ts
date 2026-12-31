import type { AccessorialItem, AccessorialKey, EquipmentType, LoadStop } from '@/types/load';
import type { CallDetails } from '@/types/loadRecord';

export const EQUIPMENT_LABELS: Record<EquipmentType, string> = {
  box_truck: 'Box / Straight Truck',
  dry_van: 'Dry Van',
  reefer: 'Reefer',
  flatbed: 'Flatbed',
  step_deck: 'Step Deck',
  power_only: 'Power Only',
  sprinter_van: 'Sprinter / Cargo Van',
  other: 'Other',
};

export const US_TIME_ZONES = [
  { value: 'America/New_York', label: 'ET (Eastern)' },
  { value: 'America/Chicago', label: 'CT (Central)' },
  { value: 'America/Denver', label: 'MT (Mountain)' },
  { value: 'America/Phoenix', label: 'MST (Arizona)' },
  { value: 'America/Los_Angeles', label: 'PT (Pacific)' },
  { value: 'America/Anchorage', label: 'AKT (Alaska)' },
  { value: 'Pacific/Honolulu', label: 'HST (Hawaii)' },
];

export function createId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createDefaultStop(type: 'pickup' | 'delivery'): LoadStop {
  return {
    id: createId(type), type, facilityName: '', streetAddress: '', city: '', state: '', zip: '', contactName: '', contactPhone: '',
    date: '', startTime: '', endTime: '',
    // Empty = not known yet. The map fills it in from the address.
    timeZone: '',
    appointmentRequired: 'yes', appointmentConfirmed: 'pending', fcfs: 'no', loadingMethod: 'live', referenceNumber: '', notes: '',
  };
}

const ACCESSORIALS: AccessorialKey[] = ['detention', 'layover', 'tonu', 'extra_stop', 'driver_assist', 'redelivery', 'sorting_pallet', 'tarping_securement', 'other'];
const createDefaultAccessorials = () =>
  Object.fromEntries(ACCESSORIALS.map((id): [AccessorialKey, AccessorialItem] => [id, { id, applies: 'unknown', amount: '', condition: '', confirmedInWriting: false }])) as Record<AccessorialKey, AccessorialItem>;

/** A new load: nothing is known, and nothing is guessed. */
export function emptyCall(): CallDetails {
  return {
    dispatcherName: '', selectedTruckId: '', callNotes: '',
    broker: { companyName: '', contactName: '', phone: '', email: '', mcNumber: '', loadId: '', verified: false, verificationSourceDate: '' },
    firstQuestions: { loadStillAvailable: false, pickupTimeCorrect: false, deliveryTimeCorrect: false, correctEquipment: false, postedRateAvailable: false },
    loadBasics: { loadType: 'not_sure', equipmentRequired: null, requiredLengthFeet: null, reeferTempMinF: null, reeferTempMaxF: null, reeferMode: 'unknown', hazmat: 'unknown', highValueOrSpecial: 'unknown' },
    freight: { commodity: '', totalWeightLbs: null, pallets: null, pieces: null, dimensionsNotProvided: false, dimensions: [], stackable: 'unknown', palletized: 'unknown', shrinkWrapped: 'unknown', specialHandlingNotes: '', photoOrDocReceived: false },
    stops: [createDefaultStop('pickup'), createDefaultStop('delivery')],
    miles: { currentTruckLocation: '', deadheadToPickup: null, loadedMiles: null, emptyAfterDelivery: null, extraRepositionMiles: null, mileageSource: 'Other', mileageCheckedAt: '', mileageConfirmed: false },
    loadingChecklist: {
      loadingDockAvailable: 'unknown', unloadingDockAvailable: 'unknown', liftgateRequired: 'unknown', palletJackRequired: 'unknown', driverAssistRequired: 'unknown', driverMustLoadUnload: 'unknown',
      strapsOrLoadBarsRequired: 'unknown', tarpsRequired: 'unknown', chainsOrBindersRequired: 'unknown', edgeProtectorsRequired: 'unknown', sealRequired: 'unknown', palletExchangeRequired: 'unknown', washoutRequired: 'unknown', ppeAndSiteRules: '',
    },
    lumper: { expected: 'unknown', estimatedAmount: null, whoPaysFirst: 'unknown', brokerReimbursesFull: 'unknown', approvalCodeNeeded: 'unknown', receiptRequired: 'unknown', notes: '' },
    accessorials: createDefaultAccessorials(),
    tracking: { appRequired: 'unknown', appName: '', eldRequired: 'unknown', checkCallFrequency: '', arrivalDepartureUpdatesRequired: 'unknown', photoPodBolRequired: 'unknown', otherInstructions: '' },
    rate: {
      brokerBaseRate: null, isAllIn: 'unknown', linehaul: null, fuelSurcharge: null, confirmedAdditionalCarrierPay: null, lumperReimbursement: null, marketLowPerLoadedMile: null, marketAvgPerLoadedMile: null, marketHighPerLoadedMile: null,
      marketSource: 'Other', marketCheckedAt: '', carrierMinTargetPerTotalMile: null, operatingCostPerMile: null, fixedTripExpenses: null, desiredMarginPercent: null, negotiationBufferPercent: null,
    },
    bookingChecklist: {
      loadStillAvailable: false, equipmentMatches: false, weightDimensionsFit: false, commodityCompatible: false, stopsDatesTimesConfirmed: false, allStopsEntered: false, loadingEquipmentConfirmed: false, lumperAccessorialsClear: false,
      brokerAuthorityChecked: false, brokerCarrierPacketComplete: false, carrierApprovedLoadAndRate: false, rateConfirmationReceived: false, rateConfirmationMatches: false, manuallyMarkedBooked: false, manuallyBookedAt: '',
    },
    terms: { negotiable: 'unknown', ourAsk: null, brokerCounter: null, paymentTermsDays: null, quickPay: 'unknown', quickPayFeePercent: null, packetRequired: 'unknown', docsNeeded: '', restrictions: '' },
  };
}
