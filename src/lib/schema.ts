/**
 * The data schema: what every kind of record looks like, how records point to each other, and what is
 * searched for often. The app checks every save against it, and MongoDB gets the same rules and indexes
 * (see onlineDb.ts). TypeScript stops the build when a field of a record type is missing here.
 */
import type { CollectionName } from './collections';
import type { BrokerFields } from '@/types/broker';
import type { CallFields } from '@/types/call';
import type { CarrierFields } from '@/types/carrier';
import type { DocumentFields } from '@/types/document';
import type { DriverFields, TruckFields } from '@/types/fleet';
import type { MarketRateFields } from '@/types/flow';
import type { InvoiceFields } from '@/types/invoice';
import type { MarketObservationFields } from '@/types/market';
import type { LoadFields } from '@/types/loadRecord';
import type { ProblemFields } from '@/types/problem';

export interface FieldRule {
  type: 'text' | 'number' | 'yes/no' | 'list' | 'group';
  /** May be empty (null). */
  empty?: boolean;
  /** The only values allowed. */
  oneOf?: readonly string[];
  /** The id of a record in this collection. */
  ref?: CollectionName;
}

const text: FieldRule = { type: 'text' };
const textOrEmpty: FieldRule = { type: 'text', empty: true };
const numberOrEmpty: FieldRule = { type: 'number', empty: true };
const yesNo: FieldRule = { type: 'yes/no' };
const list: FieldRule = { type: 'list' };
const group: FieldRule = { type: 'group' };
const groupOrEmpty: FieldRule = { type: 'group', empty: true };
const oneOf = (...values: string[]): FieldRule => ({ type: 'text', oneOf: values });
const oneOfOrEmpty = (...values: string[]): FieldRule => ({ type: 'text', oneOf: values, empty: true });
/** Links may be empty: not every truck has a carrier yet, for example. */
const ref = (to: CollectionName): FieldRule => ({ type: 'text', empty: true, ref: to });

type Shape<T> = Record<keyof T, FieldRule>;

const YES_NO_UNKNOWN = ['yes', 'no', 'unknown'];
const AUTHORITY = ['not_checked', 'active', 'inactive'];
const CHANNELS = ['email', 'portal', 'fax', 'mail', 'unknown'];
const STAGES = [
  'found', 'waiting_carrier_ok', 'broker_setup', 'rc_check', 'booked', 'driver_sheet_sent', 'going_to_pickup', 'loaded',
  'in_transit', 'delivered', 'invoiced', 'paid', 'cancelled', 'carrier_rejected', 'tonu', 'problem',
];

const carriers: Shape<CarrierFields> = {
  companyName: text, dbaName: text, ownerName: text, phone: text, email: text, address: text, afterHoursContact: text,
  dotNumber: text, mcNumber: text, operatingScope: oneOf('interstate', 'intrastate', 'unknown'),
  authorityResult: oneOf(...AUTHORITY), authorityCheckedBy: text, authorityCheckedOn: textOrEmpty, authorityNote: text,
  usesFactoring: oneOf(...YES_NO_UNKNOWN), factoringCompany: text, factoringContact: text,
  haulsHazmat: yesNo, haulsLiquor: yesNo, profile: group, insurance: group, costPerMile: groupOrEmpty, costSheet: groupOrEmpty, documents: group,
  manuallyBlocked: yesNo, blockReason: text, notes: text,
};

const trucks: Shape<TruckFields> = {
  carrierId: ref('carriers'), unitNumber: text, plateNumber: text,
  equipment: oneOf('box_truck', 'dry_van', 'reefer', 'flatbed', 'step_deck', 'power_only', 'sprinter_van', 'other'),
  status: oneOf('available', 'on_load', 'out_of_service'),
  lengthFeet: numberOrEmpty, interiorLengthIn: numberOrEmpty, interiorWidthIn: numberOrEmpty, interiorHeightIn: numberOrEmpty,
  maxPayloadLbs: numberOrEmpty, gvwrLbs: numberOrEmpty, palletSpaces: numberOrEmpty,
  hasLiftgate: yesNo, liftgateCapacityLbs: numberOrEmpty, hasPalletJack: yesNo, hasStrapsOrLoadBars: yesNo, hasTarpsAndChains: yesNo, securementTools: text,
  reeferTempMinF: numberOrEmpty, reeferTempMaxF: numberOrEmpty, hazmatCertified: yesNo,
  truckType: text, trailerNote: text, equipmentList: list, gear: group, yearMake: text, trailerNumber: text, milesPerGallon: numberOrEmpty, restrictions: text, availability: groupOrEmpty,
  roadHeightIn: numberOrEmpty, roadWidthIn: numberOrEmpty, roadLengthFt: numberOrEmpty, roadGrossLbs: numberOrEmpty, axleCount: numberOrEmpty,
  baseLocation: text, maxRadiusOrLanes: text, returnHomeNote: text,
  minTargetPerTotalMile: numberOrEmpty, operatingCostPerMile: numberOrEmpty, notes: text,
};

const drivers: Shape<DriverFields> = {
  name: text, phone: text, email: text, carrierId: ref('carriers'), assignedTruckId: ref('trucks'),
  status: oneOf('available', 'on_load', 'off_duty'), cdlClass: oneOf('A', 'B', 'C', 'none', 'unknown'), cdlState: text,
  cdlExpiresOn: textOrEmpty, medicalCardExpiresOn: textOrEmpty, tankerEndorsement: yesNo, hazmatEndorsement: yesNo, homeBase: text, preferences: group, notes: text,
};

const brokers: Shape<BrokerFields> = {
  companyName: text, mcNumber: text, dotNumber: text, mainPhone: text, mainEmail: text, portalUrl: text, afterHoursContact: text, contacts: list,
  authorityResult: oneOf(...AUTHORITY), authorityCheckedBy: text, authorityCheckedOn: textOrEmpty,
  paymentTermsDays: numberOrEmpty, quickPay: oneOf(...YES_NO_UNKNOWN), quickPayFeePercent: numberOrEmpty, quickPayDays: numberOrEmpty,
  invoiceChannel: oneOf(...CHANNELS), invoiceSendTo: text, invoiceInstructions: text,
  packetItems: list, packetOtherItems: text, packetChannel: oneOf(...CHANNELS), packetSendTo: text, carrierSetups: list,
  trackingRequirements: text, notes: text,
};

const loads: Shape<LoadFields> = {
  stage: oneOf(...STAGES), stageBeforeException: oneOfOrEmpty(...STAGES), brokerLoadNumber: text,
  brokerId: ref('brokers'), brokerName: text, carrierId: ref('carriers'), carrierName: text,
  truckId: ref('trucks'), truckLabel: text, driverId: ref('drivers'), dispatcherName: text,
  callDeskDraftId: text, call: group, checks: group, timeline: list,
  carrierApproval: groupOrEmpty, rcCheck: groupOrEmpty, driverSheet: groupOrEmpty, routeCheck: groupOrEmpty, tracking: groupOrEmpty, tasks: group, hos: groupOrEmpty,
  routePlan: groupOrEmpty, bookingOverrides: group, closing: groupOrEmpty, plan: groupOrEmpty, flow: groupOrEmpty,
};

const problems: Shape<ProblemFields> = {
  type: text, title: text, severity: oneOf('critical', 'action', 'waiting'), status: oneOf('open', 'escalated_to_carrier', 'pending_external', 'closed'),
  loadId: ref('loads'), loadNumber: text, carrierId: ref('carriers'), carrierName: text, truckId: ref('trucks'),
  owner: text, dueAt: textOrEmpty, reportedBy: text, reportedAt: text, location: text, description: text,
  steps: group, notes: list, money: groupOrEmpty, counts: groupOrEmpty, closeReason: text, closedAt: textOrEmpty, closedBy: text,
};

const invoices: Shape<InvoiceFields> = {
  invoiceNumber: text, loadId: ref('loads'), loadNumber: text, carrierId: ref('carriers'), carrierName: text, brokerId: ref('brokers'), brokerName: text,
  lines: list, payTo: group, createdBy: text, sentAt: textOrEmpty, sentTo: oneOfOrEmpty('broker', 'factoring'),
  sentChannel: oneOfOrEmpty('email', 'broker_portal', 'factoring_portal', 'mail'), sentToAddress: text, sentBy: text,
  dueDate: textOrEmpty, payments: list, shortPaid: yesNo, shortPaidProblemId: ref('problems'), notes: text,
};

/** `ownerId` is the id of a carrier, driver, truck, broker or load, as `ownerType` says. */
const documents: Shape<DocumentFields> = {
  ownerType: oneOf('carrier', 'driver', 'truck', 'broker', 'load'), ownerId: text, loadId: ref('loads'),
  type: text, status: oneOf('missing', 'requested', 'received', 'checked', 'needs_replacement'),
  fileName: text, storedAs: text, mimeType: text, sizeBytes: { type: 'number' }, uploadedBy: text, uploadedAt: text, expiresOn: textOrEmpty, note: text,
};

const calls: Shape<CallFields> = {
  kind: oneOf('cold_call', 'new_carrier', 'old_carrier', 'broker'), status: oneOf('in_progress', 'done'), title: text,
  carrierId: ref('carriers'), truckId: ref('trucks'), brokerId: ref('brokers'), loadId: ref('loads'),
  draftId: textOrEmpty, draft: groupOrEmpty, dispatcher: text, data: group, path: list, currentNode: textOrEmpty,
  outcome: oneOfOrEmpty(
    'interested', 'onboarding_started', 'not_interested', 'follow_up', 'call_back_later', 'not_qualified', 'available', 'not_available', 'issue_reported',
    'load_accepted', 'waiting_carrier_ok', 'negotiating', 'rate_not_agreed', 'load_covered', 'carrier_not_accepted', 'no_answer'
  ),
  followUpAt: textOrEmpty, followUpOf: ref('calls'), followUpDone: yesNo, notes: text, startedAt: text, endedAt: textOrEmpty,
};

const market_observations: Shape<MarketObservationFields> = {
  originCity: text, originState: text, destinationCity: text, destinationState: text,
  equipment: oneOf('box_truck', 'dry_van', 'reefer', 'flatbed', 'step_deck', 'power_only', 'sprinter_van', 'other'),
  rate: numberOrEmpty, loadedMiles: numberOrEmpty, observedOn: text,
  source: oneOf('broker_offer', 'broker_quote', 'load_board_seen', 'carrier_feedback', 'other'), note: text, recordedBy: text,
};

const market_rates: Shape<MarketRateFields> = {
  city: text, state: text, equipment: oneOf('box_truck', 'dry_van', 'reefer', 'flatbed', 'step_deck', 'power_only', 'sprinter_van', 'other'),
  outPerMile: numberOrEmpty, inPerMile: numberOrEmpty, loads: numberOrEmpty, trucks: numberOrEmpty, seenOn: text, source: text, note: text,
};

export const SCHEMA: Record<CollectionName, Record<string, FieldRule>> = { carriers, drivers, trucks, brokers, loads, problems, invoices, documents, calls, market_observations, market_rates };

/** What is searched for often. MongoDB keeps an index for each, so it stays fast with a lot of data. */
export const INDEXES: Record<CollectionName | 'activity', Record<string, 1 | -1>[]> = {
  carriers: [{ companyName: 1 }, { mcNumber: 1 }, { dotNumber: 1 }],
  drivers: [{ carrierId: 1 }, { assignedTruckId: 1 }],
  trucks: [{ carrierId: 1 }],
  brokers: [{ companyName: 1 }, { mcNumber: 1 }],
  loads: [{ stage: 1 }, { callDeskDraftId: 1 }, { carrierId: 1 }, { truckId: 1 }],
  problems: [{ loadId: 1, status: 1 }],
  invoices: [{ loadId: 1 }, { carrierId: 1, invoiceNumber: 1 }],
  documents: [{ ownerType: 1, ownerId: 1 }, { loadId: 1 }],
  calls: [{ kind: 1, status: 1 }, { carrierId: 1 }, { followUpAt: 1 }],
  market_observations: [{ originState: 1, destinationState: 1 }],
  market_rates: [{ state: 1, equipment: 1 }],
  activity: [{ at: -1 }, { recordId: 1, at: -1 }],
};

const TYPE_CHECKS: Record<FieldRule['type'], (v: unknown) => boolean> = {
  text: (v) => typeof v === 'string',
  number: (v) => typeof v === 'number' && Number.isFinite(v),
  'yes/no': (v) => typeof v === 'boolean',
  list: (v) => Array.isArray(v),
  group: (v) => typeof v === 'object' && v !== null && !Array.isArray(v),
};

/** What is wrong with these fields. Only the fields that are given are checked, so a small change stays a small check. */
export function schemaProblems(collection: CollectionName, fields: Record<string, unknown>): string[] {
  return Object.entries(fields).flatMap(([name, value]) => {
    const rule = Object.hasOwn(SCHEMA[collection], name) ? SCHEMA[collection][name] : undefined;
    if (!rule || value === undefined || (value === null && rule.empty)) return [];
    if (!TYPE_CHECKS[rule.type](value)) return [`"${name}" must be ${rule.type}`];
    if (rule.oneOf && !rule.oneOf.includes(value as string)) return [`"${name}" cannot be "${String(value)}"`];
    return [];
  });
}

const BSON = { text: 'string', number: 'number', 'yes/no': 'bool', list: 'array', group: 'object' } as const;

/** The same rules in the form MongoDB checks by itself. */
export function mongoValidator(collection: CollectionName) {
  const properties = Object.fromEntries(
    Object.entries(SCHEMA[collection]).map(([name, rule]) => [
      name,
      {
        bsonType: rule.empty ? [BSON[rule.type], 'null'] : BSON[rule.type],
        ...(rule.oneOf ? { enum: rule.empty ? [...rule.oneOf, null] : [...rule.oneOf] } : {}),
      },
    ])
  );
  const id = { bsonType: 'string' };
  return { $jsonSchema: { bsonType: 'object', required: ['_id', 'id', 'createdAt', 'updatedAt'], properties: { _id: id, id, createdAt: id, updatedAt: id, ...properties } } };
}
