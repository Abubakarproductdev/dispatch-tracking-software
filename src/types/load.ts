export type YesNoUnknown = 'yes' | 'no' | 'unknown';
export type YesNo = 'yes' | 'no';
export type YesNoPending = 'yes' | 'no' | 'pending';

export type EquipmentType =
  | 'box_truck'
  | 'dry_van'
  | 'reefer'
  | 'flatbed'
  | 'step_deck'
  | 'power_only'
  | 'sprinter_van'
  | 'other';

export type LoadType = 'full' | 'partial' | 'ltl' | 'not_sure';
export type StopType = 'pickup' | 'delivery';
export type LoadingMethod = 'live' | 'drop_trailer' | 'driver_unload' | 'other';
export type MileageSource = 'DAT' | 'Maps' | 'Broker' | 'Route map' | 'Other';
export type MarketSource = 'DAT' | 'Truckstop' | 'Other';

export type LumperPayer =
  | 'carrier_driver'
  | 'broker'
  | 'shipper_receiver'
  | 'other'
  | 'unknown';

export type LumperReimburse = 'yes' | 'no' | 'partial' | 'unknown';

export interface TruckProfile {
  id: string;
  carrierName: string;
  truckLabel: string;
  equipment: EquipmentType;
  lengthFeet: number | null;
  interiorLengthIn: number | null;
  interiorWidthIn: number | null;
  interiorHeightIn: number | null;
  maxPayloadLbs: number | null;
  gvwrLbs: number | null;
  hasLiftgate: boolean;
  liftgateCapacityLbs: number | null;
  hasPalletJack: boolean;
  palletSpaces: number | null;
  hasStrapsOrLoadBars: boolean;
  hasTarpsAndChains: boolean;
  securementTools: string;
  reeferTempMinF: number | null;
  reeferTempMaxF: number | null;
  hazmatCertified: boolean;
  baseLocation: string;
  maxRadiusOrLanes: string;
  returnHomeNote: string;
  minTargetPerTotalMile: number | null;
  operatingCostPerMile: number | null;
}

export interface FirstQuestionsChecklist {
  loadStillAvailable: boolean;
  pickupTimeCorrect: boolean;
  deliveryTimeCorrect: boolean;
  correctEquipment: boolean;
  postedRateAvailable: boolean;
}

export interface FreightDimensionItem {
  id: string;
  label: string;
  lengthIn: number | null;
  widthIn: number | null;
  heightIn: number | null;
  quantity: number | null;
}

export interface LoadStop {
  id: string;
  type: StopType;
  facilityName: string;
  streetAddress: string;
  city: string;
  state: string;
  zip: string;
  contactName: string;
  contactPhone: string;
  date: string;
  startTime: string;
  endTime: string;
  timeZone: string;
  appointmentRequired: YesNo;
  appointmentConfirmed: YesNoPending;
  fcfs: YesNo;
  loadingMethod: LoadingMethod;
  referenceNumber: string;
  notes: string;
}

export type AccessorialKey =
  | 'detention'
  | 'layover'
  | 'tonu'
  | 'extra_stop'
  | 'driver_assist'
  | 'redelivery'
  | 'sorting_pallet'
  | 'tarping_securement'
  | 'other';

export interface AccessorialItem {
  id: AccessorialKey;
  applies: YesNoUnknown;
  amount: string;
  condition: string;
  confirmedInWriting: boolean;
  freeTimeHours?: string;
  clockStarts?: string;
  proofRequired?: string;
  customName?: string;
}

export interface BookingChecklist {
  loadStillAvailable: boolean;
  equipmentMatches: boolean;
  weightDimensionsFit: boolean;
  commodityCompatible: boolean;
  stopsDatesTimesConfirmed: boolean;
  allStopsEntered: boolean;
  loadingEquipmentConfirmed: boolean;
  lumperAccessorialsClear: boolean;
  brokerAuthorityChecked: boolean;
  brokerCarrierPacketComplete: boolean;
  carrierApprovedLoadAndRate: boolean;
  rateConfirmationReceived: boolean;
  rateConfirmationMatches: boolean;
  manuallyMarkedBooked: boolean;
  manuallyBookedAt: string;
}

export interface BrokerCallTerms {
  negotiable: YesNoUnknown;
  ourAsk: number | null;
  brokerCounter: number | null;
  paymentTermsDays: number | null;
  quickPay: YesNoUnknown;
  quickPayFeePercent: number | null;
  packetRequired: YesNoUnknown;
  /** Documents and confirmations the broker wants (POD, lumper receipt, signed RC…). */
  docsNeeded: string;
  restrictions: string;
}

export interface LoadDraft {
  id: string;
  createdAt: string;
  updatedAt: string;
  dispatcherName: string;
  selectedCarrierFilter: string;
  selectedTruckId: string;
  callNotes: string;

  // Section 1: Broker & Load
  broker: {
    companyName: string;
    contactName: string;
    phone: string;
    email: string;
    mcNumber: string;
    loadId: string;
    verified: boolean;
    verificationSourceDate: string;
  };
  firstQuestions: FirstQuestionsChecklist;
  loadBasics: {
    loadType: LoadType;
    equipmentRequired: EquipmentType;
    requiredLengthFeet: number | null;
    reeferTempMinF: number | null;
    reeferTempMaxF: number | null;
    reeferMode: 'continuous' | 'cycle' | 'unknown';
    hazmat: YesNoUnknown;
    highValueOrSpecial: YesNoUnknown;
  };

  // Section 2: Freight & Stops
  freight: {
    commodity: string;
    totalWeightLbs: number | null;
    pallets: number | null;
    pieces: number | null;
    dimensionsNotProvided: boolean;
    dimensions: FreightDimensionItem[];
    stackable: YesNoUnknown;
    palletized: YesNoUnknown;
    shrinkWrapped: YesNoUnknown;
    specialHandlingNotes: string;
    photoOrDocReceived: boolean;
  };
  stops: LoadStop[];
  miles: {
    currentTruckLocation: string;
    deadheadToPickup: number | null;
    loadedMiles: number | null;
    emptyAfterDelivery: number | null;
    extraRepositionMiles: number | null;
    mileageSource: MileageSource;
    mileageCheckedAt: string;
    mileageConfirmed: boolean;
  };

  // Section 3: Requirements & Extra Charges
  loadingChecklist: {
    loadingDockAvailable: YesNoUnknown;
    unloadingDockAvailable: YesNoUnknown;
    liftgateRequired: YesNoUnknown;
    palletJackRequired: YesNoUnknown;
    driverAssistRequired: YesNoUnknown;
    driverMustLoadUnload: YesNoUnknown;
    strapsOrLoadBarsRequired: YesNoUnknown;
    tarpsRequired: YesNoUnknown;
    chainsOrBindersRequired: YesNoUnknown;
    edgeProtectorsRequired: YesNoUnknown;
    sealRequired: YesNoUnknown;
    palletExchangeRequired: YesNoUnknown;
    washoutRequired: YesNoUnknown;
    ppeAndSiteRules: string;
  };
  lumper: {
    expected: YesNoUnknown;
    estimatedAmount: number | null;
    whoPaysFirst: LumperPayer;
    brokerReimbursesFull: LumperReimburse;
    approvalCodeNeeded: YesNoUnknown;
    receiptRequired: YesNoUnknown;
    notes: string;
  };
  accessorials: Record<AccessorialKey, AccessorialItem>;
  tracking: {
    appRequired: YesNoUnknown;
    appName: string;
    eldRequired: YesNoUnknown;
    checkCallFrequency: string;
    arrivalDepartureUpdatesRequired: YesNoUnknown;
    photoPodBolRequired: YesNoUnknown;
    otherInstructions: string;
  };

  // Section 4: Rate Calculator & Booking Check
  rate: {
    brokerBaseRate: number | null;
    isAllIn: YesNoUnknown;
    linehaul: number | null;
    fuelSurcharge: number | null;
    confirmedAdditionalCarrierPay: number | null;
    lumperReimbursement: number | null;
    marketLowPerLoadedMile: number | null;
    marketAvgPerLoadedMile: number | null;
    marketHighPerLoadedMile: number | null;
    marketSource: MarketSource;
    marketCheckedAt: string;
    carrierMinTargetPerTotalMile: number | null;
    operatingCostPerMile: number | null;
    fixedTripExpenses: number | null;
    desiredMarginPercent: number | null;
    negotiationBufferPercent: number | null;
  };
  bookingChecklist: BookingChecklist;
  /** Payment and paperwork terms asked on the broker call. Missing on older drafts. */
  terms?: BrokerCallTerms;
}
