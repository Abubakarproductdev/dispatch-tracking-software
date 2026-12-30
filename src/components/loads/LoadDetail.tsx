'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, Fragment, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Building2, CalendarCheck, CalendarClock, CloudSun, DollarSign, FileText, Handshake, Info, LayoutGrid, LifeBuoy, Mail, MapPin, MessageSquare, MessageSquarePlus, Package, Pencil, PhoneCall, Route, ShieldCheck, Truck as TruckIcon, UserRound, Weight, type LucideIcon } from 'lucide-react';
import { SectionCard } from '@/components/ui/Controls';
import { StatusPill } from '@/components/records/RecordParts';
import { fetchActivity, fetchRecord, fetchRecords, saveChanges, saveNewRecord } from '@/lib/api';
import { emptyDriverFields } from '@/lib/fleet';
import type { ActivityEntry } from '@/lib/db';
import { withBrokerDefaults } from '@/lib/brokers';
import { carrierDecisionFields, findTruckConflicts, materialTerms, stageIndex as bookingStageIndex } from '@/lib/booking';
import { bookGate, emptyPlan, isBooked } from '@/lib/deal';
import { emptyTerms } from '@/lib/calls/brokerFields';
import { getCarrierReadiness, readinessSummary, withCarrierDefaults } from '@/lib/carrierReadiness';
import { calculateLoadRate, formatCurrency, formatRatePerMile } from '@/lib/calculations';
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import { stageLabel, withLoadDefaults } from '@/lib/loads';
import { getNextAction, isExceptionStage, stopTimeText } from '@/lib/loadStages';
import { buildTimeline } from '@/lib/loadTimeline';
import { loadDispatcherName, saveDispatcherName } from '@/lib/storage';
import type { Broker } from '@/types/broker';
import type { Carrier } from '@/types/carrier';
import type { Driver, Truck } from '@/types/fleet';
import type { CallDetails, CarrierApproval, LoadFields, LoadRecord, LoadStage, TimelineNote, TrackingLog, TrackingStatus } from '@/types/loadRecord';
import { stageTone } from './LoadsPage';
import { RcCheckCard } from './BookingCards';
import { BrokerVetCard, RateCard, type Draft } from './BookCards';
import { TripCard } from './TripCard';
import { DealCard, type DriverAnswer } from './DealCard';
import { NextLoadCard, PayToCard } from './PaidCards';
import { DriverSheetCard, sheetForLoad } from './DriverSheet';
import { BolCheckForm } from './TrackingCard';
import { TRACKING_STATUSES, emptyTracking } from '@/lib/tracking';
import { ClosingPanel, emptyClosing } from './ClosingPanel';
import { closingChecklist } from '@/lib/closing';
import { LoadProblemsCard } from './LoadProblemsCard';
import { DocumentsPanel } from '@/components/documents/DocumentsPanel';
import { DocumentGuide } from '@/components/documents/DocumentGuide';
import { docState } from '@/lib/documents';
import { loadDocsNeeded } from '@/lib/documentGuide';
import type { DocType, DocumentRecord } from '@/types/document';
import type { Invoice } from '@/types/invoice';
import { InvoiceCard } from '@/components/invoices/InvoiceCard';
import { invoiceState } from '@/lib/invoices';
import { blockingProblems } from '@/lib/problems';
import type { Problem } from '@/types/problem';
import { sheetState } from '@/lib/driverSheet';
import { RouteCheckCard } from './RouteCheckCard';
import { loadDispatcherPhone } from '@/lib/storage';
import { AssignmentCard, ChangeStageCard, ContactsCard } from './LoadSidePanel';
import { Papers, StageBar, StepBoard, StepScreen, type TaskActions } from './StepBoard';
import { DriverTexts, OnTheRoad, RoadLine } from './TrackDriver';
import { MAIN_MARK, MAIN_STEPS, SESSIONS, TRIP_STATUSES, getMainSteps, pageOf, sessionOf, spaceOf, type MainStepId, type SessionId, type TripStep } from '@/lib/mainSteps';
import { SESSION_ICONS } from './visuals';
import { BackLink, SpaceSwitch } from './SpaceSwitch';
import { newsTask, type BrokerNews } from '@/lib/driverMessages';
import { HoursCard, PacketCard } from './StepCards';
import { BookingCheckCard } from './BookingCheckCard';
import { bookingCheckBlockers, buildBookingCheck } from '@/lib/bookingCheck';
import { RouteWeatherPanel } from '@/components/weather/RouteWeatherPanel';
import { SegmentedControl } from '@/components/ui/Controls';
import { useNow } from '@/components/ui/useNow';
import { WORKFLOW, emptyTaskMark, getWorkflow, stepOfStage, type Tool } from '@/lib/loadWorkflow';
import { updateCarrierSetup } from '@/lib/brokers';
import { todayLocal } from '@/lib/carrierReadiness';
import type { PacketStatus } from '@/types/broker';

type Tab = 'steps' | 'check' | 'details' | 'documents' | 'messages' | 'route';
const TABS: { id: Tab; label: string; icon: LucideIcon; in: SessionId[] }[] = [
  { id: 'steps', label: 'Steps', icon: LayoutGrid, in: ['book', 'move', 'paid'] },
  { id: 'check', label: 'Booking check', icon: ShieldCheck, in: ['book', 'move'] },
  { id: 'documents', label: 'Papers', icon: FileText, in: ['move', 'paid'] },
  { id: 'messages', label: 'Calls', icon: MessageSquare, in: ['book', 'move', 'paid'] },
  { id: 'route', label: 'Route', icon: CloudSun, in: ['book', 'move'] },
  { id: 'details', label: 'Details', icon: Info, in: ['book', 'move', 'paid'] },
];
type Talk = NonNullable<TimelineNote['with']>;

/** Shows a value, or "Unknown" when nothing was entered. Never fills in a guess. */
function show(value: unknown): string {
  if (value === null || value === undefined) return 'Unknown';
  if (typeof value === 'string') return value.trim() || 'Unknown';
  if (typeof value === 'number') return Number.isFinite(value) ? value.toLocaleString('en-US') : 'Unknown';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

const YES_NO: Record<string, string> = { yes: 'Yes', no: 'No', unknown: 'Unknown', pending: 'Pending' };
const yn = (v: string) => YES_NO[v] ?? show(v);
const money = (v: number | null) => (v === null ? 'Unknown' : formatCurrency(v));
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const noSubscribe = () => () => undefined;

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</dt>
          <dd className="mt-0.5">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The load in six pictures. A dashed tile is still unknown. */
function LoadFacts({ load }: { load: LoadRecord }) {
  const { freight, rate, miles, stops, loadBasics } = load.call;
  const pickup = stops.find((s) => s.type === 'pickup');
  const drop = [...stops].reverse().find((s) => s.type === 'delivery');
  const facts: [LucideIcon, string, string][] = [
    [DollarSign, 'Rate', rate.brokerBaseRate === null ? '' : formatCurrency(rate.brokerBaseRate)],
    [Route, 'Miles', miles.loadedMiles === null ? '' : miles.loadedMiles.toLocaleString('en-US')],
    [Weight, 'Weight', freight.totalWeightLbs === null ? '' : `${freight.totalWeightLbs.toLocaleString('en-US')} lb`],
    [Package, 'Freight', freight.commodity.trim()],
    [CalendarClock, 'Pickup', [pickup?.date, pickup?.startTime].filter(Boolean).join(' ')],
    [CalendarCheck, 'Delivery', [drop?.date, drop?.startTime].filter(Boolean).join(' ')],
    [TruckIcon, 'Trailer', loadBasics.equipmentRequired ? (EQUIPMENT_LABELS[loadBasics.equipmentRequired] ?? '') : ''],
  ];
  return (
    <section aria-label="Load facts" className="flex flex-col gap-3">
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-3">
        {facts.map(([Icon, label, value]) => {
          const known = value && value !== 'Unknown';
          return (
            <li key={label} className={`flex flex-col gap-1 rounded-xl border-2 p-3 ${known ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900' : 'border-dashed border-slate-300 dark:border-slate-700'}`}>
              <span className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400"><Icon className="h-4 w-4" aria-hidden="true" />{label}</span>
              <span className={`break-words font-bold ${known ? '' : 'text-slate-400 dark:text-slate-500'}`}>{known ? value : 'Unknown'}</span>
            </li>
          );
        })}
        <li>
          <Link href={`/loads/${load.id}/edit`} className="flex h-full min-h-[64px] items-center justify-center gap-2 rounded-xl bg-blue-600 p-3 font-semibold text-white hover:bg-blue-700"><Pencil className="h-4 w-4" aria-hidden="true" /> Edit load</Link>
        </li>
      </ul>
    </section>
  );
}

/** Which papers belong to a section. */
const PAPERS_OF = (space: SessionId): DocType[] => MAIN_STEPS.filter((x) => sessionOf(x.id) === space).flatMap((x) => x.papers);

/** One load, in one of its three sections. Each section is its own page with only its own steps, papers and tools. */
export function LoadDetail({ id, space }: { id: string; space: SessionId }) {
  const router = useRouter();
  const [load, setLoad] = useState<LoadRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [carriers, setCarriers] = useState<Carrier[]>([]);
  const [trucks, setTrucks] = useState<Truck[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [allLoads, setAllLoads] = useState<LoadRecord[]>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [allDocuments, setAllDocuments] = useState<DocumentRecord[]>([]);
  // Your name is kept in this browser (same as the Call Desk) and saved with each tick.
  const storedName = useSyncExternalStore(noSubscribe, loadDispatcherName, () => '');
  const [typedName, setTypedName] = useState<string | null>(null);
  const yourName = typedName ?? storedName;
  const [noteText, setNoteText] = useState('');
  const [noteWith, setNoteWith] = useState<Talk>('broker');
  const [talkFilter, setTalkFilter] = useState<'all' | 'broker' | 'driver' | 'carrier' | 'changes'>('all');
  const [tab, setTab] = useState<Tab>('steps');
  const [routeOpened, setRouteOpened] = useState(false);
  /** null = the board with all steps. */
  const [openStep, setOpenStep] = useState<MainStepId | null>(null);
  /** Typed in the open step but not saved yet. */
  const unsaved = useRef<Draft | null>(null);
  const keepDraft = useCallback((d: Draft | null) => {
    unsaved.current = d;
  }, []);
  /** The save that is running, so a page is never left before its work is kept. */
  const saving = useRef<Promise<boolean>>(Promise.resolve(true));
  const now = useNow();

  useEffect(() => {
    fetchRecord<LoadRecord>('loads', id)
      .then((l) => setLoad(withLoadDefaults(l)))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not open this load.'));
    fetchActivity({ collection: 'loads', recordId: id, limit: 200 }).then(setActivity).catch(() => setActivity([]));
  }, [id]);

  // Carriers, documents and the rest, also read again when you come back from another tab
  // (for example after adding the carrier's insurance there).
  useEffect(() => {
    let cancelled = false;
    const read = () => Promise.all([
      fetchRecords<Broker>('brokers'),
      fetchRecords<Carrier>('carriers'),
      fetchRecords<Truck>('trucks'),
      fetchRecords<Driver>('drivers'),
      fetchRecords<LoadRecord>('loads'),
      fetchRecords<Problem>('problems'),
      fetchRecords<Invoice>('invoices'),
      fetchRecords<DocumentRecord>('documents'),
    ])
      .then(([b, c, t, d, loads, probs, invs, allDocs]) => {
        if (cancelled) return;
        setInvoices(invs);
        setAllDocuments(allDocs);
        setDocuments(allDocs.filter((d) => d.ownerType === 'load' && d.ownerId === id));
        setProblems(probs.filter((p) => p.loadId === id));
        setAllLoads(loads.map((l) => withLoadDefaults(l)));
        setBrokers(b);
        setCarriers(c);
        setTrucks(t);
        setDrivers(d);
      })
      .catch(() => {
        if (!cancelled) setActionError('Carriers, brokers and documents could not be read. Reload the page.');
      });
    void read();
    const onFocus = () => void read();
    window.addEventListener('focus', onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
    };
  }, [id]);

  /** Saves some fields of this load, with a reason for the change log. */
  const saveOnly = useCallback(
    async (fields: Partial<LoadFields>, reason: string): Promise<boolean> => {
      if (!load) return false;
      setBusy(true);
      setActionError(null);
      try {
        const by = yourName.trim();
        const saved = await saveChanges<LoadRecord>('loads', load.id, { ...fields }, by ? `${reason} (by ${by})` : reason);
        setLoad(withLoadDefaults(saved));
        fetchActivity({ collection: 'loads', recordId: load.id, limit: 200 }).then(setActivity).catch(() => undefined);
        return true;
      } catch (e) {
        setActionError(`Not saved: ${e instanceof Error ? e.message.replace(/\.+$/, '') : 'unknown error'}. Try again.`);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [load, yourName]
  );

  const broker = brokers.find((b) => b.id === load?.brokerId);
  const carrierRecord = carriers.find((c) => c.id === load?.carrierId);
  const carrierReady = useMemo(() => {
    if (!carrierRecord) return null;
    const r = getCarrierReadiness(withCarrierDefaults(carrierRecord));
    return { status: r.status, summary: readinessSummary(r) };
  }, [carrierRecord]);
  const invoiceForLoad = useMemo(() => invoices.find((i) => i.loadId === id) ?? null, [invoices, id]);
  const dispatcherPhone = useSyncExternalStore(noSubscribe, loadDispatcherPhone, () => '');
  const sheet = useMemo(
    () => (load ? sheetForLoad(load, carrierRecord, drivers.find((d) => d.id === load.driverId), yourName, dispatcherPhone) : null),
    [load, carrierRecord, drivers, yourName, dispatcherPhone]
  );
  const itemsFor = useCallback(
    (l: LoadRecord) =>
      now
        ? buildBookingCheck({
            load: l,
            carrier: carrierRecord ? withCarrierDefaults(carrierRecord) : null,
            broker: broker ? withBrokerDefaults(broker) : null,
            truck: trucks.find((t) => t.id === l.truckId) ?? null,
            driver: drivers.find((d) => d.id === l.driverId) ?? null,
            today: todayLocal(),
            now,
          })
        : [],
    [carrierRecord, broker, trucks, drivers, now]
  );
  const checkItems = useMemo(() => (load ? itemsFor(load) : []), [load, itemsFor]);
  const ctx = useMemo(() => {
    if (!load || !sheet) return null;
    const st = sheetState(load, sheet);
    return {
      load,
      broker: broker ? withBrokerDefaults(broker) : null,
      carrier: carrierReady,
      otherLoads: allLoads.filter((l) => l.id !== load.id),
      sheet: st.state === 'current' ? (st.acknowledged ? ('acknowledged' as const) : ('sent' as const)) : st.state,
      blockingProblems: blockingProblems(problems),
      docs: documents,
      invoice: invoiceForLoad ? { state: invoiceState(invoiceForLoad), dueDate: invoiceForLoad.dueDate } : null,
      freightProblemResolved: problems.some((p) => p.type === 'weight_differs' && p.status === 'closed'),
      bookingCheck: bookingCheckBlockers(checkItems),
      payTo: carrierRecord?.usesFactoring === 'yes' ? ('factoring' as const) : carrierRecord?.usesFactoring === 'no' ? ('direct' as const) : null,
    };
  }, [load, sheet, broker, carrierReady, allLoads, problems, documents, invoiceForLoad, checkItems, carrierRecord]);
  const next = useMemo(() => (ctx ? getNextAction(ctx) : null), [ctx]);
  const flow = useMemo(
    () => (ctx && now ? getWorkflow({ ...ctx, now, driverName: drivers.find((d) => d.id === ctx.load.driverId)?.name }) : null),
    [ctx, now, drivers]
  );
  const carrierNames = useMemo(() => Object.fromEntries(carriers.map((c) => [c.id, c.companyName])), [carriers]);
  const timeline = useMemo(
    () =>
      buildTimeline(activity, load?.timeline ?? [], {
        carriers: carrierNames,
        trucks: Object.fromEntries(trucks.map((t) => [t.id, `Unit ${t.unitNumber}`])),
        drivers: Object.fromEntries(drivers.map((d) => [d.id, d.name])),
      }),
    [activity, load?.timeline, carrierNames, trucks, drivers]
  );

  const session = SESSIONS.find((x) => x.id === space)!;
  if (error) {
    return (
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6">
        <BackLink space={space} />
        <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-400">{error}</p>
      </main>
    );
  }
  if (!load || !ctx || !next || !sheet || !flow) return <main className="flex-1 p-6 text-sm text-slate-500">Loading load…</main>;

  /** Moves the load on as far as its checks allow, but not past `last`. */
  const moveOn = (from: LoadRecord, last: LoadStage, savedBroker?: Broker): LoadRecord => {
    const st = sheetState(from, sheet);
    const now = { ...ctx, ...(savedBroker ? { broker: withBrokerDefaults(savedBroker) } : {}), bookingCheck: bookingCheckBlockers(itemsFor(from)), sheet: st.state === 'current' ? (st.acknowledged ? ('acknowledged' as const) : ('sent' as const)) : st.state };
    let moved = from;
    for (let i = 0; i < 6; i++) {
      const to = getNextAction({ ...now, load: moved }).canMoveTo;
      if (!to || bookingStageIndex(to) > bookingStageIndex(last)) break;
      moved = { ...moved, stage: to };
    }
    return moved;
  };

  /** Up to the driver sheet the stage follows the checks by itself. After that it follows what the driver reports. */
  const autoLimit = (): LoadStage => (bookingStageIndex(load.stage) < bookingStageIndex('driver_sheet_sent') ? 'driver_sheet_sent' : stepOfStage(load).stages.at(-1)!);
  const saveAndMove = async (fields: Partial<LoadFields>, reason: string): Promise<boolean> => {
    if (fields.stage || isExceptionStage(load.stage) || load.stage === 'paid') return saveOnly(fields, reason);
    const { stage } = moveOn({ ...load, ...fields }, autoLimit());
    if (stage === load.stage) return saveOnly(fields, reason);
    const rcSigned = bookingStageIndex('booked');
    if (bookingStageIndex(load.stage) >= rcSigned || bookingStageIndex(stage) < rcSigned) return saveOnly({ ...fields, stage }, reason);
    // The server checks this move again. Keep what was typed even if it says no.
    if (!(await saveOnly(fields, reason))) return false;
    await saveOnly({ stage }, `Stage moved to “${stageLabel(stage)}”`);
    return true;
  };
  const save = (fields: Partial<LoadFields>, reason: string) => {
    saving.current = saveAndMove(fields, reason);
    return saving.current;
  };

  const c = load.call;
  const rate = calculateLoadRate({
    deadheadToPickup: c.miles.deadheadToPickup,
    loadedMiles: c.miles.loadedMiles,
    emptyAfterDelivery: c.miles.emptyAfterDelivery,
    extraRepositionMiles: c.miles.extraRepositionMiles,
    mileageConfirmed: c.miles.mileageConfirmed,
    brokerBaseRate: c.rate.brokerBaseRate,
    confirmedAdditionalCarrierPay: c.rate.confirmedAdditionalCarrierPay,
    lumperReimbursement: c.rate.lumperReimbursement,
    carrierMinTargetPerTotalMile: c.rate.carrierMinTargetPerTotalMile,
    operatingCostPerMile: c.rate.operatingCostPerMile,
    fixedTripExpenses: c.rate.fixedTripExpenses,
    desiredMarginPercent: c.rate.desiredMarginPercent,
    negotiationBufferPercent: c.rate.negotiationBufferPercent,
    marketLowPerLoadedMile: c.rate.marketLowPerLoadedMile,
    marketAvgPerLoadedMile: c.rate.marketAvgPerLoadedMile,
    marketHighPerLoadedMile: c.rate.marketHighPerLoadedMile,
    marketSource: c.rate.marketSource,
    marketCheckedAt: c.rate.marketCheckedAt,
  });
  const accessorials = Object.values(c.accessorials).filter((a) => a.applies === 'yes');
  const driver = drivers.find((d) => d.id === load.driverId);

  const name = yourName.trim();
  const openTab = (nextTab: Tab) => {
    if (nextTab !== tab) flushDraft();
    setTab(nextTab);
    if (nextTab === 'route') setRouteOpened(true);
  };
  const mainSteps = getMainSteps({ ...ctx, now, driverName: drivers.find((d) => d.id === load.driverId)?.name }, flow);
  const shownStep = mainSteps.find((x) => x.id === openStep) ?? null;
  /** Anything typed and not saved, once. */
  const takeDraft = () => {
    const d = unsaved.current;
    unsaved.current = null;
    return d;
  };
  const flushDraft = () => {
    const d = takeDraft();
    if (d) void save(d.fields, d.reason);
  };
  /** To another page, after everything is saved. Stays here when saving failed, with the reason on screen. */
  const leaveTo = async (href: string) => {
    flushDraft();
    const kept = await saving.current;
    saving.current = Promise.resolve(true);
    if (kept) router.push(href);
  };
  const showStep = (step: MainStepId | null) => {
    if (step && sessionOf(step) !== space) return void leaveTo(`/loads/${sessionOf(step)}/${load.id}`);
    flushDraft();
    setOpenStep(step);
    window.scrollTo({ top: 0 });
  };
  const markStep = (step: MainStepId, done: boolean) => {
    const checks = { ...load.checks };
    if (done) checks[`${MAIN_MARK}${step}`] = { by: name, at: new Date().toISOString() };
    else delete checks[`${MAIN_MARK}${step}`];
    const d = takeDraft();
    void save({ ...d?.fields, checks }, `Step “${mainSteps.find((x) => x.id === step)?.title}” ${done ? 'marked done' : 'opened again'}`);
  };

  const openTool = (tool: Tool) => {
    if (tool === 'route' || tool === 'documents') return openTab(tool);
    if (tool === 'details') return router.push(`/loads/${load.id}/edit`);
    if (tool === 'carrier') return router.push(load.carrierId ? `/carriers?id=${load.carrierId}` : '/carriers');
    if (tool === 'problems') router.push(`/problems?new=1&load=${load.id}`);
  };

  const sheetSent = load.driverSheet?.versions.at(-1);
  const actions: TaskActions = {
    busy,
    yourName,
    onMark: (task, mark, done) => {
      const at = new Date().toISOString();
      if (done === undefined) return void save({ tasks: { ...load.tasks, [task.id]: mark } }, `Task updated: ${task.name}`);
      const reason = `${done ? 'Done' : 'Open again'}: ${task.name}`;
      if (!task.check) {
        return void save({ tasks: { ...load.tasks, [task.id]: { ...mark, status: done ? 'completed' : null, doneAt: done ? at : null, doneBy: done ? name : '' } } }, reason);
      }
      // Shared with the stage checklist, so it only has to be ticked once.
      const checks = { ...load.checks };
      if (done) checks[task.check] = { by: name, at };
      else delete checks[task.check];
      void save({ checks, ...(task.mark?.status ? { tasks: { ...load.tasks, [task.id]: { ...mark, status: null } } } : {}) }, reason);
    },
    onLog: (note) => void save({ timeline: [...load.timeline, { ...note, id: crypto.randomUUID(), at: new Date().toISOString(), by: name }] }, note.kind === 'message' ? 'Message logged' : 'Call logged'),
    onUpload: async (type, file, note) => {
      const form = new FormData();
      for (const [k, v] of Object.entries({ ownerType: 'load', ownerId: load.id, type, note, expiresOn: '', uploadedBy: name })) form.set(k, v);
      form.set('file', file);
      try {
        const res = await fetch('/api/files', { method: 'POST', body: form });
        const data = (await res.json()) as { record?: DocumentRecord; error?: string };
        if (!res.ok || !data.record) return `Not uploaded: ${data.error ?? res.status}`;
        setDocuments((list) => [data.record!, ...list]);
        return null;
      } catch {
        return 'Not uploaded. Check that the app is running and try again.';
      }
    },
    onTool: openTool,
  };

  /** Owner-operators drive themselves: reuse the name and phone from the carrier. */
  const addOwnerAsDriver = async () => {
    if (!carrierRecord) return;
    try {
      const made = await saveNewRecord<Driver>('drivers', { ...emptyDriverFields(), name: carrierRecord.ownerName.trim(), phone: carrierRecord.phone, email: carrierRecord.email, carrierId: carrierRecord.id, assignedTruckId: load.truckId }, `Owner added as driver (by ${name})`);
      setDrivers((list) => [...list, made]);
      await save({ driverId: made.id }, 'Driver assigned on the Load page');
    } catch (e) {
      setActionError(`Not saved: ${e instanceof Error ? e.message.replace(/\.+$/, '') : 'unknown error'}. Try again.`);
    }
  };

  const setPacket = async (status: PacketStatus) => {
    if (!broker || !load.carrierId) return;
    setBusy(true);
    setActionError(null);
    try {
      const today = todayLocal();
      const changed = updateCarrierSetup(withBrokerDefaults(broker), load.carrierId, status === 'sent' ? { status, sentOn: today, sentBy: name } : { status, responseOn: today });
      const saved = await saveChanges<Broker>('brokers', broker.id, { carrierSetups: changed.carrierSetups }, `Packet for ${load.carrierName || 'carrier'}: ${status} (by ${name})`);
      setBrokers((list) => list.map((x) => (x.id === saved.id ? saved : x)));
      const { stage } = isExceptionStage(load.stage) ? load : moveOn(load, autoLimit(), saved);
      if (stage !== load.stage) await saveOnly({ stage }, `Stage moved to “${stageLabel(stage)}”`);
    } catch (e) {
      setActionError(`Not saved: ${e instanceof Error ? e.message.replace(/\.+$/, '') : 'unknown error'}. Try again.`);
    } finally {
      setBusy(false);
    }
  };

  const saveCarrier = async (fields: Partial<Carrier>, reason: string) => {
    if (!carrierRecord) return;
    setBusy(true);
    setActionError(null);
    try {
      const saved = await saveChanges<Carrier>('carriers', carrierRecord.id, { ...fields }, `${reason} (by ${name})`);
      setCarriers((list) => list.map((x) => (x.id === saved.id ? saved : x)));
    } catch (e) {
      setActionError(`Not saved: ${e instanceof Error ? e.message.replace(/\.+$/, '') : 'unknown error'}. Try again.`);
    } finally {
      setBusy(false);
    }
  };

  // ---- Book / Don't book ----
  const answerRecord = (call: CallDetails, a: DriverAnswer): CarrierApproval => ({
    decision: a.yes ? 'approved' : 'rejected', carrierPerson: a.person, method: a.method, approvedRate: a.yes ? call.rate.brokerBaseRate : null,
    conditions: '', recordedBy: name, at: new Date().toISOString(), terms: materialTerms({ ...load, call }),
  });
  const callFields = (call: CallDetails) => ({ call, brokerLoadNumber: call.broker.loadId || load.brokerLoadNumber });
  const bookLoad = (call: CallDetails, answer: DriverAnswer | null) => {
    takeDraft();
    const mark = { by: name, at: new Date().toISOString() };
    void save(
      {
        ...callFields(call),
        ...(answer ? { carrierApproval: answerRecord(call, answer) } : {}),
        checks: {
          ...load.checks,
          'carrier_ok.sent': load.checks['carrier_ok.sent'] ?? mark,
          ...(call.stops.find((s) => s.type === 'pickup')?.referenceNumber && !load.checks['sheet.pu_number'] ? { 'sheet.pu_number': mark } : {}),
        },
        ...(isBooked(load) ? {} : { plan: { ...(load.plan ?? emptyPlan()), decision: { result: 'booked' as const, ...mark, reason: '' } } }),
      },
      isBooked(load) ? `${answer?.person ?? 'Driver'} said yes to the new terms` : `Load booked${call.rate.brokerBaseRate !== null ? ` for ${formatCurrency(call.rate.brokerBaseRate)}` : ''}${answer ? `, ${answer.person} said yes` : ''}`
    );
  };
  const dontBook = (call: CallDetails, why: string, answer: DriverAnswer | null) => {
    takeDraft();
    const at = new Date().toISOString();
    void save(
      {
        ...callFields(call),
        plan: { ...(load.plan ?? emptyPlan()), decision: { result: 'not_booked', by: name, at, reason: why } },
        ...(answer && !answer.yes
          ? carrierDecisionFields(load, answerRecord(call, answer))
          : { stage: 'cancelled' as const, stageBeforeException: load.stage === 'problem' ? load.stageBeforeException : load.stage }),
      },
      `Not booked: ${why}`
    );
  };
  const openAgain = () => {
    const before = load.stageBeforeException ?? 'found';
    void save(
      {
        stage: bookingStageIndex(before) >= bookingStageIndex('broker_setup') ? 'waiting_carrier_ok' : before,
        stageBeforeException: null,
        ...(load.plan ? { plan: { ...load.plan, decision: null } } : {}),
        ...(load.carrierApproval?.decision === 'rejected' ? { carrierApproval: null } : {}),
      },
      'Load opened again'
    );
  };
  const askText = (call: CallDetails) => {
    const rule = WORKFLOW.flatMap((x) => x.tasks).find((t) => t.id === 'info.sent_carrier');
    return rule?.message?.text({ ...ctx, now, load: { ...load, call } }) ?? '';
  };

  const brokerTold = (tracking: TrackingLog, news: BrokerNews, text: string) => {
    const at = new Date().toISOString();
    const taskId = newsTask(news, load);
    const task = flow.steps.flatMap((x) => x.tasks).find((t) => t.id === taskId);
    void save(
      {
        tracking,
        timeline: [...load.timeline, { id: crypto.randomUUID(), at, by: name, kind: 'message', with: 'broker', text, taskId }],
        ...(task?.check
          ? { checks: { ...load.checks, [task.check]: { by: name, at } } }
          : { tasks: { ...load.tasks, [taskId]: { ...(load.tasks[taskId] ?? emptyTaskMark()), status: 'completed' as const, doneAt: at, doneBy: name } } }),
      },
      `Broker told: ${text}`
    );
  };

  /** The button under the current step: on to the first stage of the next step. */
  const rule = stepOfStage(load);
  const ahead = isExceptionStage(load.stage) || load.stage === 'paid' ? load : moveOn(load, WORKFLOW.find((x) => x.id === rule.id + 1)?.stages[0] ?? 'paid');
  const moveLabel =
    // The truck is only "going to pickup" when the driver says so (Tracking).
    ahead.stage === load.stage || load.stage === 'driver_sheet_sent'
      ? null
      : ahead.stage === 'booked'
        ? 'All checked: ready to go'
        : ahead.stage === 'paid'
          ? 'Close the load'
          : `Move to ${stageLabel(ahead.stage)}`;
  const finishStep = () => void saveOnly({ stage: ahead.stage }, `Stage moved to “${stageLabel(ahead.stage)}”`);

  const changeStage = (to: LoadStage, reason: string) => {
    const leavingNormal = !isExceptionStage(load.stage) && isExceptionStage(to);
    void save(
      {
        stage: to,
        stageBeforeException: leavingNormal ? load.stage : isExceptionStage(to) ? load.stageBeforeException : null,
      },
      reason
    );
  };

  const assignTruck = (truckId: string | null) => {
    const truck = trucks.find((t) => t.id === truckId);
    const driverStays = truck && drivers.find((d) => d.id === load.driverId)?.carrierId === truck.carrierId;
    void save(
      {
        truckId: truck ? truck.id : null,
        truckLabel: truck ? `Unit ${truck.unitNumber}` : '',
        carrierId: truck ? truck.carrierId || null : null,
        carrierName: truck?.carrierId ? carrierNames[truck.carrierId] ?? '' : '',
        driverId: driverStays ? load.driverId : null,
      },
      'Truck assigned on the Load page'
    );
  };

  /** Saves tracking. A status update also moves the stage on, but only as far as the checklists allow. */
  const saveTracking = (tracking: TrackingLog, reason: string, status?: TrackingStatus) => {
    const target = TRACKING_STATUSES.find((s) => s.id === status)?.stage ?? null;
    let moved: LoadRecord = { ...load, tracking };
    if (target && !isExceptionStage(load.stage)) {
      moved = moveOn(moved, target);
    }
    const fields: Partial<LoadFields> = moved.stage !== load.stage ? { tracking, stage: moved.stage } : { tracking };
    void save(fields, fields.stage ? `${reason}. Stage moved to “${stageLabel(moved.stage)}”` : reason);
  };

  /** After an invoice change: refresh it, and move the load to Invoiced / Paid when the checklist allows. */
  const invoiceSaved = (inv: Invoice, reason: string) => {
    setInvoices((list) => [...list.filter((i) => i.id !== inv.id), inv]);
    if (isExceptionStage(load.stage)) return;
    let moved: LoadRecord = load;
    const withInvoice = { ...ctx, invoice: { state: invoiceState(inv), dueDate: inv.dueDate } };
    for (let i = 0; i < 2; i++) {
      const n = getNextAction({ ...withInvoice, load: moved });
      if (!n.canMoveTo || !['invoiced', 'paid'].includes(n.canMoveTo)) break;
      moved = { ...moved, stage: n.canMoveTo };
    }
    if (moved.stage !== load.stage) void save({ stage: moved.stage }, `${reason}. Stage moved to “${stageLabel(moved.stage)}”`);
  };

  const workStage = isExceptionStage(load.stage) ? load.stageBeforeException ?? 'found' : load.stage;

  /** The form that belongs to a task, shown right inside it. */
  const renderTool = (tool: Tool, step: MainStepId): ReactNode => {
    switch (tool) {
      case 'assign':
        return (
          <AssignmentCard
            load={load}
            trucks={trucks}
            drivers={drivers}
            carrierNames={carrierNames}
            busy={busy}
            onAssignTruck={assignTruck}
            onAssignDriver={(driverId) => void save({ driverId }, 'Driver assigned on the Load page')}
            ownerName={carrierRecord?.profile?.operatingType === 'owner_operator' ? carrierRecord.ownerName?.trim() : ''}
            onAddOwner={() => void addOwnerAsDriver()}
          />
        );
      case 'route_time':
        return (
          <TripCard
            load={load}
            yourName={yourName}
            busy={busy}
            truck={trucks.find((t) => t.id === load.truckId) ?? null}
            costPerMile={c.rate.operatingCostPerMile ?? trucks.find((t) => t.id === load.truckId)?.operatingCostPerMile ?? null}
            onSave={save}
            onDraft={keepDraft}
          />
        );
      case 'rate_check':
        return <RateCard load={load} yourName={yourName} busy={busy} truck={trucks.find((t) => t.id === load.truckId) ?? null} otherLoads={ctx.otherLoads} onSave={save} onDraft={keepDraft} />;
      case 'broker_vet':
        return <BrokerVetCard load={load} yourName={yourName} busy={busy} broker={broker ?? null} otherLoads={ctx.otherLoads} invoices={invoices} onSave={save} />;
      case 'deal':
        return (
          <DealCard
            key={load.stage === 'cancelled' || load.stage === 'carrier_rejected' ? 'closed' : 'open'}
            load={load}
            yourName={yourName}
            busy={busy}
            driver={driver ?? null}
            askText={askText}
            gateFor={(call) => {
              const next = { ...load, ...callFields(call) };
              return bookGate(next, itemsFor(next), findTruckConflicts(next, ctx.otherLoads));
            }}
            onBook={bookLoad}
            onDontBook={dontBook}
            onSaveTerms={(call) => {
              takeDraft();
              void save(callFields(call), 'Call with the broker written down');
            }}
            onOpenAgain={openAgain}
            onOpenCheck={() => openTab('check')}
            onDraft={keepDraft}
          />
        );
      case 'on_the_road':
        return step in TRIP_STATUSES ? <OnTheRoad load={load} yourName={yourName} busy={busy} driver={driver ?? null} step={step as TripStep} onSave={saveTracking} onTold={brokerTold} /> : null;
      case 'pay_to':
        return (
          <PayToCard
            key={`${carrierRecord?.id}-${carrierRecord?.usesFactoring}`}
            carrier={carrierRecord ? { ...carrierRecord, ...withCarrierDefaults(carrierRecord) } : null}
            docs={allDocuments.filter((d) => d.ownerType === 'carrier' && d.ownerId === load.carrierId)}
            busy={busy}
            yourName={yourName}
            onSave={(fields, reason) => void saveCarrier(fields, reason)}
          />
        );
      case 'next_load':
        return <NextLoadCard load={load} />;
      case 'packet':
        return <PacketCard load={load} broker={broker ? { ...broker, ...withBrokerDefaults(broker) } : null} busy={busy} yourName={yourName} onStatus={setPacket} onNeeded={(packetRequired) => void save({ call: { ...c, terms: { ...(c.terms ?? emptyTerms()), packetRequired } } }, packetRequired === 'yes' ? 'Broker sent a carrier packet' : 'Broker needs no carrier packet')} />;
      case 'rc':
        if (['cancelled', 'tonu', 'carrier_rejected'].includes(load.stage)) return null;
        return <RcCheckCard load={load} yourName={yourName} busy={busy} onSave={(rcCheck, reason) => void save({ rcCheck }, reason)} />;
      case 'sheet':
        return <DriverSheetCard load={load} sheet={sheet} yourName={yourName} busy={busy} onSave={(driverSheet, reason) => void save({ driverSheet }, reason)} />;
      case 'gps_check':
        return <RouteCheckCard key={load.routeCheck?.at ?? 'open'} load={load} yourName={yourName} busy={busy} onSave={(routeCheck, reason) => void save({ routeCheck }, reason)} />;
      case 'hours':
        return <HoursCard load={load} yourName={yourName} busy={busy} onSave={(hos) => void save({ hos, checks: { ...load.checks, 'sheet.hos': { by: name, at: hos.at } } }, 'Driver’s hours written down')} />;
      case 'bol':
        return <BolCheckForm key={load.tracking?.bol?.checkedAt ?? 'new'} load={load} log={load.tracking ?? emptyTracking()} yourName={yourName} busy={busy} onSave={saveTracking} />;
      case 'invoice':
        if (['cancelled', 'carrier_rejected'].includes(load.stage)) return null;
        return (
          <InvoiceCard
            load={load}
            invoice={invoiceForLoad}
            allInvoices={invoices}
            carrier={carrierRecord ? { ...carrierRecord, ...withCarrierDefaults(carrierRecord) } : null}
            carrierDocs={allDocuments.filter((d) => d.ownerType === 'carrier' && d.ownerId === load.carrierId)}
            broker={broker ? { ...broker, ...withBrokerDefaults(broker) } : null}
            problems={problems}
            loadDocs={documents}
            yourName={yourName}
            part={step === 'invoice' ? 'make' : step === 'send' ? 'send' : 'money'}
            onSaved={invoiceSaved}
          />
        );
      case 'closing':
        return (
          <ClosingPanel
            key={load.closing?.closedAt ?? 'open'}
            closing={load.closing}
            items={(draft) => closingChecklist(load, documents, draft, blockingProblems(problems))}
            suggestedTerms={broker?.paymentTermsDays ? `Net ${broker.paymentTermsDays}` : ''}
            yourName={yourName}
            busy={busy}
            onClose={(closing) => void saveOnly({ closing }, closing.exception ? `Load closed with an exception allowed by ${closing.exception.authorizedBy}: ${closing.exception.reason}` : 'Load closed: all papers on file')}
            onReopen={() => void saveOnly({ closing: { ...(load.closing ?? emptyClosing()), closedAt: null, closedBy: '' } }, 'Load closing reopened')}
          />
        );
      default:
        return null;
    }
  };

  const addNote = (kind: TimelineNote['kind']) => {
    const text = noteText.trim();
    if (!text) return;
    const note: TimelineNote = { id: crypto.randomUUID(), at: new Date().toISOString(), by: yourName.trim(), kind, text, ...(kind === 'note' ? {} : { with: noteWith }) };
    void save({ timeline: [...load.timeline, note] }, { call: 'Call logged', message: 'Message logged', note: 'Note added' }[kind]).then(() => setNoteText(''));
  };

  const talk = timeline.filter((t) => (talkFilter === 'all' ? true : talkFilter === 'changes' ? t.kind === 'change' : t.with === talkFilter));

  // The header shows only what matters in this section.
  const place = (type: 'pickup' | 'delivery') => {
    const stop = type === 'pickup' ? c.stops.find((x) => x.type === type) : [...c.stops].reverse().find((x) => x.type === type);
    return [stop?.city, stop?.state].filter((v) => v?.trim()).join(', ');
  };
  const dollars = c.rate.brokerBaseRate === null ? '' : c.rate.brokerBaseRate.toLocaleString('en-US');
  const headFacts: [LucideIcon, string | undefined, string][] = {
    book: [
      [MapPin, place('pickup') || place('delivery') ? `${place('pickup') || '?'} to ${place('delivery') || '?'}` : '', 'No cities'],
      [Handshake, load.brokerName, 'No broker'],
      [DollarSign, dollars, 'No rate'],
    ] satisfies [LucideIcon, string | undefined, string][],
    move: [
      [TruckIcon, load.truckLabel, 'No truck'],
      [UserRound, driver?.name, 'No driver'],
      [Handshake, load.brokerName, 'No broker'],
    ] satisfies [LucideIcon, string | undefined, string][],
    paid: [
      [DollarSign, dollars, 'No rate'],
      [Building2, load.carrierName, 'No carrier'],
      [Handshake, load.brokerName, 'No broker'],
    ] satisfies [LucideIcon, string | undefined, string][],
  }[space];
  const SpaceIcon = SESSION_ICONS[space];
  const where = spaceOf(load, documents);
  const home = pageOf(where);
  const order = (x: SessionId) => SESSIONS.findIndex((y) => y.id === x);
  const elsewhere = home === space ? null : where === 'not_booked' ? 'This load was not booked.' : order(home) > order(space) ? (space === 'book' ? 'This load is booked.' : 'This load is delivered.') : home === 'book' ? 'This load is not booked yet.' : 'This load has no POD yet.';

  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-4 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackLink space={space} onLeave={(href) => void leaveTo(href)} />
        <label className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm ${name ? '' : 'border border-amber-400 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40'}`}>
          <span className="font-semibold">{name ? 'Your name' : 'Type your name to start'}</span>
          <input
            value={yourName}
            onChange={(e) => {
              setTypedName(e.target.value);
              saveDispatcherName(e.target.value);
            }}
            className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
          />
        </label>
      </div>

      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
          <div className="flex min-w-0 items-center gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white"><SpaceIcon className="h-7 w-7" aria-hidden="true" /></span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-blue-700 dark:text-blue-300">{session.title}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="text-2xl font-bold">Load {load.brokerLoadNumber || '(no number yet)'}</h1>
                {(session.stages.includes(load.stage) || isExceptionStage(load.stage)) && <StatusPill tone={stageTone(load.stage)}>{stageLabel(load.stage)}</StatusPill>}
              </div>
            </div>
          </div>
          <SpaceSwitch id={load.id} space={space} steps={mainSteps} onLeave={(href) => void leaveTo(href)} />
        </div>
        <div className="grid items-end gap-x-8 gap-y-3 lg:grid-cols-[minmax(0,1fr)_minmax(280px,420px)]">
          <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {headFacts.map(([Icon, value, none]) => (
              <li key={none} className={`flex items-center gap-1.5 ${value ? 'font-medium' : 'text-slate-500 dark:text-slate-400'}`}><Icon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />{value || none}</li>
            ))}
          </ul>
          {space === 'move' && <RoadLine load={load} compact />}
        </div>
        {elsewhere && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-slate-100 px-4 py-2 text-sm font-medium dark:bg-slate-800">
            {elsewhere}
            <button type="button" onClick={() => void leaveTo(`/loads/${home}/${load.id}`)} className="inline-flex min-h-[44px] items-center gap-1 font-semibold text-blue-700 hover:underline dark:text-blue-300">Open {SESSIONS.find((x) => x.id === home)!.title} <ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
          </p>
        )}
      </header>

      {actionError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{actionError}</p>}

      <nav aria-label="Load views" className="-mx-4 overflow-x-auto border-b border-slate-200 px-4 sm:mx-0 sm:px-0 dark:border-slate-800">
        <div className="flex min-w-max gap-1">
          {TABS.filter((t) => t.in.includes(space)).map((t) => (
            <button
              key={t.id}
              type="button"
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => openTab(t.id)}
              className={`min-h-[44px] border-b-2 px-3 text-sm font-semibold ${tab === t.id ? 'border-blue-600 text-blue-700 dark:text-blue-300' : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}`}
            >
              <span className="inline-flex items-center gap-2"><t.icon className="h-4 w-4" aria-hidden="true" />{t.label}</span>
            </button>
          ))}
        </div>
      </nav>

      {tab === 'steps' && !shownStep && (
        <>
          <StepBoard space={space} steps={mainSteps} off={busy || !name} onOpen={showStep} onMarkStep={markStep} />
          <StageBar space={space} stage={load.stage} workStage={workStage} next={next} moveLabel={moveLabel} onMove={finishStep} busy={busy} />
          {space !== 'book' && <div className="grid gap-4 md:grid-cols-2 md:items-start">
            <LoadProblemsCard loadId={load.id} problems={problems} />
            <Link
              href={`/problems/solver?load=${encodeURIComponent(load.id)}&loadNumber=${encodeURIComponent(load.brokerLoadNumber)}`}
              className="flex min-h-[60px] items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 font-semibold hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900"
            >
              <LifeBuoy className="h-6 w-6 text-red-600" aria-hidden="true" /> Something went wrong?
            </Link>
          </div>}
        </>
      )}

      {tab === 'steps' && shownStep && (
        <StepScreen key={shownStep.id} steps={mainSteps} step={shownStep} off={busy || !name} notes={load.timeline} docs={documents} actions={actions} onOpen={showStep} onMarkStep={markStep}>
          {shownStep.id === 'load' && <LoadFacts load={load} />}
          {shownStep.tools.map((t) => <Fragment key={t}>{renderTool(t, shownStep.id)}</Fragment>)}
          {shownStep.id === 'load' && <ContactsCard load={load} />}
          {shownStep.id === 'brief' && <DriverTexts load={load} sheet={sheet} />}
        </StepScreen>
      )}

      {tab === 'check' && (
        <BookingCheckCard
          items={checkItems}
          yourName={yourName}
          busy={busy}
          onTick={(checkId, mark) => {
            const checks = { ...load.checks };
            if (mark) checks[checkId] = mark;
            else delete checks[checkId];
            void save({ checks }, mark ? `Booking check ticked: ${checkId}` : `Booking check un-ticked: ${checkId}`);
          }}
          onOverride={(itemId, o) => {
            const bookingOverrides = { ...load.bookingOverrides };
            if (o) bookingOverrides[itemId] = o;
            else delete bookingOverrides[itemId];
            void save({ bookingOverrides }, o ? `Booking exception for “${itemId}” allowed by ${o.authorizedBy}: ${o.reason}` : `Booking exception for “${itemId}” removed`);
          }}
        />
      )}

      {tab === 'messages' && (
        <div className="max-w-3xl">
          <SectionCard title="Calls and messages" subtitle="Everything said and changed on this load, newest first.">
            <div className="mb-4 flex flex-col gap-2">
              <SegmentedControl<Talk>
                name="Who was it with?"
                value={noteWith}
                onChange={setNoteWith}
                options={[{ value: 'broker', label: 'Broker' }, { value: 'driver', label: 'Driver' }, { value: 'carrier', label: 'Carrier' }, { value: 'other', label: 'Other' }]}
              />
              <label htmlFor="load-note" className="text-sm font-medium">What was said?</label>
              <textarea
                id="load-note"
                rows={2}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="e.g. Called broker, pickup # is 55812"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy || !noteText.trim()} onClick={() => addNote('call')} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
                  <PhoneCall className="h-4 w-4" aria-hidden="true" /> Log call
                </button>
                <button type="button" disabled={busy || !noteText.trim()} onClick={() => addNote('message')} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">
                  <Mail className="h-4 w-4" aria-hidden="true" /> Log text or email
                </button>
                <button type="button" disabled={busy || !noteText.trim()} onClick={() => addNote('note')} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">
                  <MessageSquarePlus className="h-4 w-4" aria-hidden="true" /> Add note
                </button>
              </div>
            </div>
            {c.callNotes.trim() && (
              <p className="mb-3 rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
                <span className="font-semibold">Notes from the Call Desk:</span> {c.callNotes}
              </p>
            )}
            <div className="mb-4">
              <SegmentedControl
                name="Show"
                value={talkFilter}
                onChange={setTalkFilter}
                options={[{ value: 'all', label: 'Everything' }, { value: 'broker', label: 'Broker' }, { value: 'driver', label: 'Driver' }, { value: 'carrier', label: 'Carrier' }, { value: 'changes', label: 'Changes' }]}
              />
            </div>
            {talk.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">Nothing written down yet.</p>}
            <ol className="flex flex-col gap-3">
              {talk.map((t) => (
                <li key={t.id} className="border-l-2 border-slate-200 pl-3 text-sm dark:border-slate-700">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {when(t.at)} · <span className="font-semibold">{t.title}</span>
                    {t.by && ` · ${t.by}`}
                  </p>
                  {t.lines.map((line, i) => (
                    <p key={i} className={t.kind === 'change' ? '' : 'whitespace-pre-wrap'}>{line}</p>
                  ))}
                  {t.reason && <p className="text-xs text-slate-500 dark:text-slate-400">Reason: {t.reason}</p>}
                </li>
              ))}
            </ol>
          </SectionCard>
        </div>
      )}

      {tab === 'documents' && (
        <div className="flex flex-col gap-4">
          <Papers types={PAPERS_OF(space).filter((t) => t === 'carrier_packet' ? c.terms?.packetRequired !== 'no' : loadDocsNeeded(load).some((d) => d.type === t && d.required) || docState(documents, t) !== 'missing')} docs={documents} off={busy || !yourName.trim()} onUpload={actions.onUpload} />
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {space === 'move' && <li className="flex items-center gap-2">Driver sheet <StatusPill tone={sheetSent ? 'green' : 'slate'}>{sheetSent ? `Sent v${sheetSent.version}${load.driverSheet?.acknowledgedVersion ? ', confirmed' : ''}` : 'Not sent'}</StatusPill></li>}
            {space === 'paid' && <li className="flex items-center gap-2">Invoice <StatusPill tone={invoiceForLoad?.sentAt ? 'green' : invoiceForLoad ? 'amber' : 'slate'}>{invoiceForLoad?.sentAt ? `Sent ${invoiceForLoad.invoiceNumber}` : invoiceForLoad ? 'Draft, not sent' : 'Not made'}</StatusPill></li>}
          </ul>
          <DocumentsPanel ownerType="load" ownerId={load.id} yourName={yourName} title="All files" onChange={setDocuments} />
          {space === 'move' && <DocumentGuide load={load} docs={documents} />}
        </div>
      )}

      {/* Stays in place once opened, so the results are not lost when switching. */}
      {routeOpened && (
        <div hidden={tab !== 'route'}>
          <RouteWeatherPanel
            key={`${load.id}-${load.truckId}`}
            stops={c.stops}
            truckLocation={c.miles.currentTruckLocation}
            typedLoadedMiles={c.miles.loadedMiles}
            deadheadMiles={c.miles.deadheadToPickup}
            reportedHours={load.hos && { drive: load.hos.driveHoursLeft, duty: load.hos.dutyHoursLeft, cycle: load.hos.cycleHoursLeft }}
            saved={load.routePlan}
            onSave={async (routePlan) => void (await save({ routePlan }, 'Route weather checked'))}
          />
        </div>
      )}

      {tab === 'details' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          <div className="flex min-w-0 flex-col gap-4">
          <SectionCard title={`Stops (${c.stops.length})`} subtitle="Times are local to each stop.">
            <ol className="flex flex-col gap-3">
              {c.stops.map((s, i) => (
                <li key={s.id} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800">
                  <p className="font-semibold">
                    {i + 1}. {s.type === 'pickup' ? 'Pickup' : 'Delivery'}: {show(s.facilityName)}
                  </p>
                  <p>{[s.streetAddress, s.city, s.state, s.zip].map((x) => x.trim()).filter(Boolean).join(', ') || 'Address unknown'}</p>
                  <p className="font-medium">{stopTimeText(s)}</p>
                  <p className="text-slate-600 dark:text-slate-300">
                    Appointment needed: {yn(s.appointmentRequired)}
                    {s.appointmentRequired === 'yes' && ` · confirmed: ${yn(s.appointmentConfirmed)}`}
                    {s.referenceNumber.trim() && ` · ref ${s.referenceNumber}`}
                  </p>
                  {s.notes.trim() && <p className="mt-1 text-slate-600 dark:text-slate-300">{s.notes}</p>}
                </li>
              ))}
            </ol>
          </SectionCard>

          <SectionCard title="Freight">
            <Facts
              rows={[
                ['Commodity', show(c.freight.commodity)],
                ['Weight (lbs)', show(c.freight.totalWeightLbs)],
                ['Pallets', show(c.freight.pallets)],
                ['Pieces', show(c.freight.pieces)],
                ['Equipment', EQUIPMENT_LABELS[c.loadBasics.equipmentRequired] ?? 'Unknown'],
                ['Hazmat', yn(c.loadBasics.hazmat)],
              ]}
            />
            {c.freight.specialHandlingNotes.trim() && <p className="mt-3 text-sm">Handling: {c.freight.specialHandlingNotes}</p>}
          </SectionCard>

          <SectionCard title="Rate summary" subtitle="Lumper money is kept separate: it is paid back, it is not carrier pay.">
            <Facts
              rows={[
                ['Broker rate', money(c.rate.brokerBaseRate)],
                ['All-in?', yn(c.rate.isAllIn)],
                ['Linehaul', money(c.rate.linehaul)],
                ['Fuel surcharge', money(c.rate.fuelSurcharge)],
                ['Confirmed extra pay', money(c.rate.confirmedAdditionalCarrierPay)],
                ['Total carrier pay', rate.hasOffer ? formatCurrency(rate.carrierRevenue) : 'Unknown'],
                ['Loaded / total miles', c.miles.loadedMiles === null ? 'Unknown' : `${show(rate.loadedMiles)} / ${show(rate.totalMiles)}`],
                ['Rate per loaded mile', formatRatePerMile(rate.ratePerLoadedMile)],
                ['Rate per total mile', formatRatePerMile(rate.effectiveRateAllMiles)],
              ]}
            />
            <div className="mt-4">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Extra charges (accessorials)</p>
              {accessorials.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">None marked as applying.</p>
              ) : (
                <ul className="flex flex-col gap-1 text-sm">
                  {accessorials.map((a) => (
                    <li key={a.id}>
                      <span className="font-semibold capitalize">{a.customName || a.id.replace(/_/g, ' ')}</span>: {show(a.amount)}
                      {a.freeTimeHours && ` · ${a.freeTimeHours} h free`}
                      {a.condition && ` · ${a.condition}`}
                      {a.confirmedInWriting ? ' · confirmed in writing' : ' · not confirmed in writing yet (not counted as pay)'}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="mt-4 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Lumper (separate)</p>
              <Facts
                rows={[
                  ['Lumper expected', yn(c.lumper.expected)],
                  ['Estimated amount', money(c.lumper.estimatedAmount)],
                  ['Who pays first', c.lumper.whoPaysFirst === 'unknown' ? 'Unknown' : show(c.lumper.whoPaysFirst).replace(/_/g, ' ')],
                  ['Receipt required', yn(c.lumper.receiptRequired)],
                ]}
              />
            </div>
          </SectionCard>

          </div>
          <aside className="flex flex-col gap-4">
            <Link href={`/loads/${load.id}/edit`} className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800">
              Change the load details
            </Link>
            <ContactsCard load={load} />
            <ChangeStageCard load={load} busy={busy} onChange={changeStage} />
          </aside>
        </div>
      )}
    </main>
  );
}
