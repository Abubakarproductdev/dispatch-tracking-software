import type { BookingChecklist, LoadDraft } from '@/types/load';

export const BOOKING_CHECKLIST_ITEMS: Array<{
  key: keyof Omit<BookingChecklist, 'manuallyMarkedBooked' | 'manuallyBookedAt'>;
  label: string;
  group: 'broker_load' | 'carrier_ratecon';
}> = [
  {
    key: 'loadStillAvailable',
    label: 'Load is still available.',
    group: 'broker_load',
  },
  {
    key: 'equipmentMatches',
    label: 'Truck/equipment matches load.',
    group: 'broker_load',
  },
  {
    key: 'weightDimensionsFit',
    label: "Weight and dimensions fit the truck's stated capacity.",
    group: 'broker_load',
  },
  {
    key: 'commodityCompatible',
    label: 'Commodity is allowed and compatible.',
    group: 'broker_load',
  },
  {
    key: 'stopsDatesTimesConfirmed',
    label:
      'Pickup and delivery addresses, dates, appointment times and time zones are confirmed.',
    group: 'broker_load',
  },
  {
    key: 'allStopsEntered',
    label: 'All stops are entered.',
    group: 'broker_load',
  },
  {
    key: 'loadingEquipmentConfirmed',
    label: 'Loading/unloading and special equipment requirements are confirmed.',
    group: 'broker_load',
  },
  {
    key: 'lumperAccessorialsClear',
    label: 'Lumper and accessorial payment terms are clear.',
    group: 'broker_load',
  },
  {
    key: 'brokerAuthorityChecked',
    label: 'Broker identity and authority have been checked using a trusted source.',
    group: 'broker_load',
  },
  {
    key: 'brokerCarrierPacketComplete',
    label: 'Broker-carrier setup/packet is complete if required.',
    group: 'broker_load',
  },
  {
    key: 'carrierApprovedLoadAndRate',
    label: 'Carrier/owner has approved this exact load and rate.',
    group: 'carrier_ratecon',
  },
  {
    key: 'rateConfirmationReceived',
    label: 'Rate confirmation has been received.',
    group: 'carrier_ratecon',
  },
  {
    key: 'rateConfirmationMatches',
    label:
      'Rate confirmation matches agreed rate, carrier legal name, MC, load ID, stops, times, equipment, weight, accessorials and payment terms.',
    group: 'carrier_ratecon',
  },
];

export type BookingReadinessState =
  | 'not_ready'
  | 'ready_for_carrier_approval'
  | 'approved_by_carrier';

export interface MissingFieldItem {
  id: string;
  section: string;
  label: string;
  brokerQuestion: string;
}

export interface BookingEvaluation {
  state: BookingReadinessState;
  statusLabel: string;
  missingCriticalFields: MissingFieldItem[];
  uncheckedPreApprovalItems: string[];
  uncheckedPostApprovalItems: string[];
  canMarkBookedManually: boolean;
}

export function getMissingQuestions(draft: LoadDraft): MissingFieldItem[] {
  const missing: MissingFieldItem[] = [];

  if (!draft.broker.companyName.trim()) {
    missing.push({
      id: 'broker-company',
      section: 'Broker & Load',
      label: 'Broker company name',
      brokerQuestion: 'Can you confirm your brokerage company name and MC number?',
    });
  }
  if (!draft.broker.loadId.trim()) {
    missing.push({
      id: 'load-id',
      section: 'Broker & Load',
      label: 'Load ID / reference number',
      brokerQuestion: 'What is the load ID or reference number?',
    });
  }
  if (!draft.firstQuestions.loadStillAvailable) {
    missing.push({
      id: 'still-available',
      section: 'First Questions',
      label: 'Confirm load is still available',
      brokerQuestion: 'Is the load still available?',
    });
  }
  if (!draft.firstQuestions.pickupTimeCorrect) {
    missing.push({
      id: 'pickup-time-check',
      section: 'First Questions',
      label: 'Confirm posted pickup date/time',
      brokerQuestion: 'Is the posted pickup date and time still accurate?',
    });
  }
  if (!draft.firstQuestions.deliveryTimeCorrect) {
    missing.push({
      id: 'delivery-time-check',
      section: 'First Questions',
      label: 'Confirm posted delivery date/time',
      brokerQuestion: 'Is the posted delivery date and time still accurate?',
    });
  }
  if (!draft.firstQuestions.correctEquipment) {
    missing.push({
      id: 'equipment-check',
      section: 'First Questions',
      label: 'Confirm required equipment',
      brokerQuestion: 'Can you confirm the exact trailer/truck type and length required?',
    });
  }
  if (!draft.firstQuestions.postedRateAvailable) {
    missing.push({
      id: 'rate-check',
      section: 'First Questions',
      label: 'Confirm posted rate availability',
      brokerQuestion: 'Is the posted rate still available, or what are you paying on this lane?',
    });
  }

  if (draft.loadBasics.hazmat === 'unknown') {
    missing.push({
      id: 'hazmat',
      section: 'Load Basics',
      label: 'Hazmat status (Yes/No)',
      brokerQuestion: 'Is there any hazmat on this load?',
    });
  }

  if (!draft.freight.commodity.trim()) {
    missing.push({
      id: 'commodity',
      section: 'Freight & Stops',
      label: 'Commodity / product',
      brokerQuestion: 'What is the exact commodity/product?',
    });
  }
  if (draft.freight.totalWeightLbs === null || draft.freight.totalWeightLbs <= 0) {
    missing.push({
      id: 'weight',
      section: 'Freight & Stops',
      label: 'Total freight weight (lbs)',
      brokerQuestion: 'What is the total weight in pounds?',
    });
  }
  if (
    !draft.freight.dimensionsNotProvided &&
    draft.freight.dimensions.every(
      (d) => d.lengthIn === null && d.widthIn === null && d.heightIn === null
    )
  ) {
    missing.push({
      id: 'dimensions',
      section: 'Freight & Stops',
      label: 'Freight dimensions (or mark not provided)',
      brokerQuestion: 'What are the pallet or piece dimensions (L x W x H) and pallet count?',
    });
  }
  if (draft.freight.palletized === 'unknown' || draft.freight.stackable === 'unknown') {
    missing.push({
      id: 'pallet-stack',
      section: 'Freight & Stops',
      label: 'Palletized / stackable details',
      brokerQuestion: 'Is the freight palletized, shrink-wrapped, and stackable?',
    });
  }

  draft.stops.forEach((stop, index) => {
    const label = `${stop.type === 'pickup' ? 'Pickup' : 'Delivery'} #${index + 1}`;
    if (!stop.city.trim() || !stop.state.trim()) {
      missing.push({
        id: `stop-loc-${stop.id}`,
        section: 'Stops',
        label: `${label} city & state`,
        brokerQuestion: `What is the city, state, and ZIP for ${label}?`,
      });
    }
    if (!stop.date.trim()) {
      missing.push({
        id: `stop-date-${stop.id}`,
        section: 'Stops',
        label: `${label} date`,
        brokerQuestion: `What is the exact date and appointment/FCFS window for ${label}?`,
      });
    }
    if (!stop.startTime.trim()) {
      missing.push({
        id: `stop-time-${stop.id}`,
        section: 'Stops',
        label: `${label} window / appointment time`,
        brokerQuestion: `What are the shipping/receiving hours or appointment time (and local time zone) at ${label}?`,
      });
    }
  });

  if (draft.miles.loadedMiles === null || draft.miles.loadedMiles <= 0) {
    missing.push({
      id: 'loaded-miles',
      section: 'Route Miles',
      label: 'Loaded miles (from DAT/route tool)',
      brokerQuestion: 'Can you confirm the exact stop addresses so I can verify route mileage?',
    });
  }

  if (
    draft.loadingChecklist.loadingDockAvailable === 'unknown' ||
    draft.loadingChecklist.unloadingDockAvailable === 'unknown'
  ) {
    missing.push({
      id: 'docks',
      section: 'Loading & Equipment',
      label: 'Loading/unloading dock availability',
      brokerQuestion: 'Do both the shipper and receiver have standard loading docks, or is a liftgate/pallet jack needed?',
    });
  }

  if (
    draft.loadingChecklist.driverAssistRequired === 'unknown' ||
    draft.loadingChecklist.driverMustLoadUnload === 'unknown'
  ) {
    missing.push({
      id: 'driver-assist',
      section: 'Loading & Equipment',
      label: 'Driver assist / load-unload requirement',
      brokerQuestion: 'Is this no-touch freight, or is any driver assist or driver unload required?',
    });
  }

  if (draft.lumper.expected === 'unknown') {
    missing.push({
      id: 'lumper-expected',
      section: 'Lumper Fee',
      label: 'Lumper fee expected? (Yes/No)',
      brokerQuestion: 'Is a lumper fee expected at delivery? If yes, who pays and how is it reimbursed?',
    });
  } else if (
    draft.lumper.expected === 'yes' &&
    (draft.lumper.whoPaysFirst === 'unknown' ||
      draft.lumper.brokerReimbursesFull === 'unknown' ||
      draft.lumper.receiptRequired === 'unknown')
  ) {
    missing.push({
      id: 'lumper-terms',
      section: 'Lumper Fee',
      label: 'Lumper payment, reimbursement & receipt terms',
      brokerQuestion: 'For the lumper fee, who pays upfront, do you reimburse 100% with receipt, and is an approval code required?',
    });
  }

  if (draft.accessorials.detention.applies === 'unknown') {
    missing.push({
      id: 'detention-terms',
      section: 'Accessorials',
      label: 'Detention terms',
      brokerQuestion: 'What are your detention free-time hours and hourly rate, and what proof is required?',
    });
  }

  if (draft.accessorials.tonu.applies === 'unknown') {
    missing.push({
      id: 'tonu-terms',
      section: 'Accessorials',
      label: 'TONU terms',
      brokerQuestion: 'What is your TONU rate if the load cancels after dispatch?',
    });
  }

  if (draft.tracking.appRequired === 'unknown') {
    missing.push({
      id: 'tracking-app',
      section: 'Tracking',
      label: 'Tracking app requirement',
      brokerQuestion: 'Is tracking required (such as MacroPoint, FourKites, or Trucker Tools)?',
    });
  }

  if (draft.rate.brokerBaseRate === null || draft.rate.brokerBaseRate <= 0) {
    missing.push({
      id: 'broker-rate',
      section: 'Rate Calculator',
      label: 'Broker offered rate ($)',
      brokerQuestion: 'What is your all-in offer on this load?',
    });
  }

  return missing;
}

export function evaluateBookingStatus(draft: LoadDraft): BookingEvaluation {
  const allMissing = getMissingQuestions(draft);

  // Critical fields required before carrier approval
  const criticalMissingIds = new Set([
    'broker-company',
    'commodity',
    'weight',
    'loaded-miles',
    'broker-rate',
  ]);
  const criticalMissing = allMissing.filter(
    (m) =>
      criticalMissingIds.has(m.id) ||
      m.id.startsWith('stop-loc-') ||
      m.id.startsWith('stop-date-')
  );

  const preApprovalItems = BOOKING_CHECKLIST_ITEMS.filter(
    (item) => item.group === 'broker_load'
  );
  const uncheckedPreApprovalItems = preApprovalItems
    .filter((item) => !draft.bookingChecklist[item.key])
    .map((item) => item.label);

  const postApprovalItems = BOOKING_CHECKLIST_ITEMS.filter(
    (item) => item.group === 'carrier_ratecon'
  );
  const uncheckedPostApprovalItems = postApprovalItems
    .filter((item) => !draft.bookingChecklist[item.key])
    .map((item) => item.label);

  const brokerDetailsComplete =
    criticalMissing.length === 0 &&
    draft.broker.companyName.trim().length > 0 &&
    draft.broker.verified;

  if (draft.bookingChecklist.carrierApprovedLoadAndRate) {
    return {
      state: 'approved_by_carrier',
      statusLabel: 'APPROVED BY CARRIER — verify signed rate confirmation',
      missingCriticalFields: criticalMissing,
      uncheckedPreApprovalItems,
      uncheckedPostApprovalItems,
      canMarkBookedManually:
        draft.bookingChecklist.carrierApprovedLoadAndRate &&
        draft.bookingChecklist.rateConfirmationReceived &&
        draft.bookingChecklist.rateConfirmationMatches,
    };
  }

  if (brokerDetailsComplete && uncheckedPreApprovalItems.length === 0) {
    return {
      state: 'ready_for_carrier_approval',
      statusLabel: 'READY FOR CARRIER APPROVAL',
      missingCriticalFields: criticalMissing,
      uncheckedPreApprovalItems,
      uncheckedPostApprovalItems,
      canMarkBookedManually: false,
    };
  }

  return {
    state: 'not_ready',
    statusLabel: 'NOT READY — missing information',
    missingCriticalFields: criticalMissing,
    uncheckedPreApprovalItems,
    uncheckedPostApprovalItems,
    canMarkBookedManually: false,
  };
}
