import type { DbRecord } from '@/lib/db';
import type { LoadFlow } from '@/types/flow';
import type { LoadDraft } from '@/types/load';
import type { TripAnswer, TripRoute } from '@/types/trip';
import type { SavedRoutePlan } from '@/types/weather';

/** The 12 normal stages of a load, plus the ways a load can stop early or get stuck. */
export type LoadStage =
  | 'found'
  | 'waiting_carrier_ok'
  | 'broker_setup'
  | 'rc_check'
  | 'booked'
  | 'driver_sheet_sent'
  | 'going_to_pickup'
  | 'loaded'
  | 'in_transit'
  | 'delivered'
  | 'invoiced'
  | 'paid'
  | 'cancelled'
  | 'carrier_rejected'
  | 'tonu'
  | 'problem';

/** Everything typed on the Call Desk, kept exactly as typed so nothing has to be typed twice. */
export type CallDetails = Omit<LoadDraft, 'id' | 'createdAt' | 'updatedAt' | 'selectedCarrierFilter'>;

/** A ticked checklist item: who ticked it and when (UTC). */
export interface CheckMark {
  by: string;
  at: string;
}

/** A call, message or note written on the load page. */
export interface TimelineNote {
  id: string;
  at: string;
  by: string;
  kind: 'call' | 'note' | 'message';
  text: string;
  /** Who it was with. Missing on older notes. */
  with?: 'broker' | 'driver' | 'carrier' | 'other';
  /** The task it belongs to, when it was written there. */
  taskId?: string;
}

export type TaskStatus =
  | 'not_started'
  | 'pending'
  | 'in_progress'
  | 'waiting_broker'
  | 'waiting_driver'
  | 'completed'
  | 'delayed'
  | 'attention'
  | 'not_needed';

/** What the dispatcher wrote on one task of the load. */
export interface TaskMark {
  /** null = let the app work it out. */
  status: TaskStatus | null;
  person: string;
  notes: string;
  /** Own reminder time (UTC), instead of the usual one. */
  dueAt: string | null;
  doneAt: string | null;
  doneBy: string;
}

/** The driver's hours as read from the ELD. Never worked out from GPS. */
export interface HosReport {
  driveHoursLeft: number | null;
  dutyHoursLeft: number | null;
  cycleHoursLeft: number | null;
  source: 'eld_screen' | 'driver_said' | 'carrier_said';
  at: string;
  by: string;
  note: string;
}

/** The terms the carrier decides on. If any of these change, the carrier must approve again. */
export interface MaterialTerms {
  carrierId: string | null;
  truckId: string | null;
  brokerBaseRate: number | null;
  isAllIn: string;
  linehaul: number | null;
  fuelSurcharge: number | null;
  confirmedAdditionalCarrierPay: number | null;
  stops: { type: string; place: string; date: string; startTime: string; endTime: string; timeZone: string }[];
  totalWeightLbs: number | null;
  commodity: string;
  equipment: string;
  hazmat: string;
  reeferTempMinF: number | null;
  reeferTempMaxF: number | null;
}

export type CarrierDecision = 'approved' | 'rejected' | 'needs_clarification';

export interface CarrierApproval {
  decision: CarrierDecision;
  /** Who at the carrier answered, e.g. "Mike (owner)". */
  carrierPerson: string;
  method: 'phone' | 'text' | 'email' | 'in_person';
  approvedRate: number | null;
  conditions: string;
  /** Dispatcher who recorded it, and when (UTC). */
  recordedBy: string;
  at: string;
  terms: MaterialTerms;
}

export type RcItem =
  | 'rate'
  | 'pickup'
  | 'delivery'
  | 'weight'
  | 'equipment'
  | 'commodity'
  | 'references'
  | 'extra_terms'
  | 'carrier_name';

export interface RcCheck {
  /** Local date the RC was received (YYYY-MM-DD). */
  receivedOn: string | null;
  items: Partial<Record<RcItem, 'matches' | 'wrong'>>;
  note: string;
  checkedBy: string;
  checkedAt: string | null;
  /** When the dispatcher asked the broker to fix it (UTC). */
  correctionRequestedAt: string | null;
  /** The terms the RC was checked against. */
  terms: MaterialTerms | null;
}

/** One version of the driver dispatch sheet that was sent to the driver. */
export interface SheetVersion {
  version: number;
  /** A fingerprint of everything on the sheet, to notice when the load changes. */
  fingerprint: string;
  sentAt: string;
  sentBy: string;
  method: 'text' | 'email' | 'app' | 'printed';
}

export interface DriverSheetLog {
  versions: SheetVersion[];
  acknowledgedVersion: number | null;
  acknowledgedAt: string | null;
  acknowledgedBy: string;
}

/** What the driver said after checking the chosen route on their own truck GPS. */
export interface RouteCheck {
  /** Which route it was. When the route changes, the driver has to check again. */
  key: string;
  result: 'ok' | 'different';
  routeName: string;
  /** What the GPS shows instead. */
  note: string;
  at: string;
  by: string;
}

export type TrackingStatus = 'going_to_pickup' | 'at_pickup' | 'loaded' | 'in_transit' | 'at_delivery' | 'delivered' | 'check_call';
export type UpdateSource = 'driver_call' | 'driver_text' | 'eld_app' | 'broker' | 'dispatcher';

/** One tracking update. `at` is when it happened (UTC); `recordedAt` is when it was typed in. */
export interface TrackingUpdate {
  id: string;
  at: string;
  recordedAt: string;
  by: string;
  status: TrackingStatus;
  /** Which stop (index into call.stops) for at/departed-stop updates. */
  stopIndex: number | null;
  source: UpdateSource;
  location: string;
  eta: string;
  note: string;
  brokerUpdated: boolean;
}

/** What the BOL says vs. what was actually loaded, plus the seal. */
export interface BolCheck {
  bolNumber: string;
  bolPieces: number | null;
  bolPallets: number | null;
  bolWeightLbs: number | null;
  loadedPieces: number | null;
  loadedPallets: number | null;
  sealNumber: string;
  noSeal: boolean;
  photoReceived: boolean;
  checkedBy: string;
  checkedAt: string;
}

export interface StopTimes {
  arrivedAt: string | null;
  departedAt: string | null;
}

export interface TrackingLog {
  updates: TrackingUpdate[];
  /** Arrival / departure per stop, keyed by the stop's index. */
  stopTimes: Record<string, StopTimes>;
  bol: BolCheck | null;
  /** Hours between check calls. */
  checkCallHours: number;
}

/** A booking check the dispatcher chose to go past, with the reason and who allowed it. */
export interface CheckOverride {
  reason: string;
  /** The person who allowed it, e.g. the carrier owner or the dispatch manager. */
  authorizedBy: string;
  by: string;
  at: string;
}

/** Closing the load: the exception (when papers are missing) and who closed it. */
export interface LoadClosing {
  /** Where the truck is empty after delivery. */
  emptyLocation: string;
  /** Payment terms written down at closing, e.g. "Quick pay 2%, 2 days" or "Net 30". */
  paymentTerms: string;
  /** Allowed exception when a required paper is missing. */
  exception: CheckOverride | null;
  closedAt: string | null;
  closedBy: string;
}

/** A way to drive: found by the map service, or typed by hand on older loads. */
export interface RouteOption {
  id: string;
  /** e.g. "I-40". */
  name: string;
  /** Cities on the way, as typed. */
  via: string;
  miles: number | null;
  tolls: number | null;
  /** The last weather check of this route. */
  weather: SavedRoutePlan | null;
  /** Everything the map service found. Missing on routes typed by hand. */
  facts?: TripRoute;
}

/** The end of session 1: Book, or Don't book. */
export interface BookingDecision {
  result: 'booked' | 'not_booked';
  by: string;
  at: string;
  /** Why not. Empty when booked. */
  reason: string;
}

/** What was worked out before and during the broker call. */
export interface LoadPlan {
  decision: BookingDecision | null;
  routes: RouteOption[];
  chosenRouteId: string | null;
  /** Times and addresses the routes were worked out with. */
  trip?: TripAnswer | null;
  /** Planning speed. null = the usual one. */
  mph: number | null;
  /** Is there a next load near the delivery? The dispatcher's own answer. */
  reload: 'good' | 'ok' | 'poor' | null;
  reloadNote: string;
}

export interface LoadFields {
  stage: LoadStage;
  /** The broker's own load / reference number. */
  brokerLoadNumber: string;
  brokerId: string | null;
  brokerName: string;
  carrierId: string | null;
  carrierName: string;
  truckId: string | null;
  truckLabel: string;
  driverId: string | null;
  dispatcherName: string;
  /** The Call Desk draft this load came from. Saving the same call again updates this load. */
  callDeskDraftId: string;
  call: CallDetails;
  /** Ticked checklist items, by item id. */
  checks: Record<string, CheckMark>;
  /** Calls and notes added on the load page (newest last). */
  timeline: TimelineNote[];
  /** Where the load was before it was cancelled / put on a problem, so it can go back. */
  stageBeforeException: LoadStage | null;
  carrierApproval: CarrierApproval | null;
  rcCheck: RcCheck | null;
  driverSheet: DriverSheetLog | null;
  routeCheck: RouteCheck | null;
  tracking: TrackingLog | null;
  /** The dispatcher's marks on the workflow tasks, by task id. */
  tasks: Record<string, TaskMark>;
  hos: HosReport | null;
  /** The last route weather check. */
  routePlan: SavedRoutePlan | null;
  /** Booking checks passed by an allowed exception, by check id. */
  bookingOverrides: Record<string, CheckOverride>;
  closing: LoadClosing | null;
  plan: LoadPlan | null;
  /** The eight workflow steps. null on loads from before them. */
  flow: LoadFlow | null;
}

export type LoadRecord = DbRecord & LoadFields;
