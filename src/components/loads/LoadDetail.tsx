'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Mail, MessageSquarePlus, PhoneCall } from 'lucide-react';
import { SectionCard } from '@/components/ui/Controls';
import { StatusPill } from '@/components/records/RecordParts';
import { fetchActivity, fetchRecord, fetchRecords, saveChanges, saveNewRecord } from '@/lib/api';
import { emptyDriverFields } from '@/lib/fleet';
import type { ActivityEntry } from '@/lib/db';
import { withBrokerDefaults } from '@/lib/brokers';
import { carrierDecisionFields, stageIndex as bookingStageIndex } from '@/lib/booking';
import { getCarrierReadiness, readinessSummary, withCarrierDefaults } from '@/lib/carrierReadiness';
import { calculateLoadRate, formatCurrency, formatRatePerMile } from '@/lib/calculations';
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import { routeSummary, stageLabel, withLoadDefaults } from '@/lib/loads';
import { getLoadDocuments, getNextAction, isExceptionStage, stopTimeText } from '@/lib/loadStages';
import { buildTimeline } from '@/lib/loadTimeline';
import { loadDispatcherName, saveDispatcherName } from '@/lib/storage';
import type { Broker } from '@/types/broker';
import type { Carrier } from '@/types/carrier';
import type { Driver, Truck } from '@/types/fleet';
import type { LoadFields, LoadRecord, LoadStage, TimelineNote, TrackingLog, TrackingStatus, TrackingUpdate } from '@/types/loadRecord';
import { stageTone } from './LoadsPage';
import { CarrierOkCard, RcCheckCard } from './BookingCards';
import { DriverSheetCard, sheetForLoad } from './DriverSheet';
import { BolCheckForm, TrackingCard } from './TrackingCard';
import { TRACKING_STATUSES, addUpdate, currentStopIndex, emptyTracking } from '@/lib/tracking';
import { MARK_PREFIX, buildProgress, progressReminders } from '@/lib/progress';
import { ProgressPanel } from './ProgressPanel';
import { ClosingPanel, emptyClosing } from './ClosingPanel';
import { closingChecklist } from '@/lib/closing';
import { LoadProblemsCard } from './LoadProblemsCard';
import { DOC_STATUS_TONE, DocumentsPanel } from '@/components/documents/DocumentsPanel';
import { DocumentGuide } from '@/components/documents/DocumentGuide';
import { DOC_STATUS_LABELS, docState } from '@/lib/documents';
import type { DocumentRecord } from '@/types/document';
import type { Invoice } from '@/types/invoice';
import { InvoiceCard } from '@/components/invoices/InvoiceCard';
import { invoiceState } from '@/lib/invoices';
import { blockingProblems } from '@/lib/problems';
import type { Problem } from '@/types/problem';
import { sheetState } from '@/lib/driverSheet';
import { loadDispatcherPhone } from '@/lib/storage';
import { AssignmentCard, ChangeStageCard, ContactsCard } from './LoadSidePanel';
import { DoNow, LoadGuide, type TaskActions } from './LoadSteps';
import { HoursCard, PacketCard } from './StepCards';
import { BookingCheckCard } from './BookingCheckCard';
import { bookingCheckBlockers, buildBookingCheck } from '@/lib/bookingCheck';
import { RouteWeatherPanel } from '@/components/weather/RouteWeatherPanel';
import { SegmentedControl } from '@/components/ui/Controls';
import { useNow } from '@/components/ui/useNow';
import { WORKFLOW, getWorkflow, stepOfStage, type Tool } from '@/lib/loadWorkflow';
import { updateCarrierSetup } from '@/lib/brokers';
import { todayLocal } from '@/lib/carrierReadiness';
import type { PacketStatus } from '@/types/broker';

type Tab = 'steps' | 'check' | 'progress' | 'closing' | 'details' | 'documents' | 'messages' | 'route';
const TABS: { id: Tab; label: string }[] = [
  { id: 'steps', label: 'Steps' },
  { id: 'check', label: 'Booking check' },
  { id: 'progress', label: 'Progress and messages' },
  { id: 'closing', label: 'Closing' },
  { id: 'messages', label: 'Calls and messages' },
  { id: 'documents', label: 'Documents' },
  { id: 'route', label: 'Route and weather' },
  { id: 'details', label: 'Load details' },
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

export function LoadDetail({ id }: { id: string }) {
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
  /** null = follow the load's current step. */
  const [pickedStep, setPickedStep] = useState<number | null>(null);
  const [openTask, setOpenTask] = useState<string | null>(null);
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
    async (fields: Partial<LoadFields>, reason: string) => {
      if (!load) return;
      setBusy(true);
      setActionError(null);
      try {
        const by = yourName.trim();
        const saved = await saveChanges<LoadRecord>('loads', load.id, { ...fields }, by ? `${reason} (by ${by})` : reason);
        setLoad(withLoadDefaults(saved));
        setActivity(await fetchActivity({ collection: 'loads', recordId: load.id, limit: 200 }));
      } catch (e) {
        setActionError(`Not saved: ${e instanceof Error ? e.message.replace(/\.+$/, '') : 'unknown error'}. Try again.`);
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
  const checkItems = useMemo(
    () =>
      load && now
        ? buildBookingCheck({
            load,
            carrier: carrierRecord ? withCarrierDefaults(carrierRecord) : null,
            broker: broker ? withBrokerDefaults(broker) : null,
            truck: trucks.find((t) => t.id === load.truckId) ?? null,
            driver: drivers.find((d) => d.id === load.driverId) ?? null,
            today: todayLocal(),
            now,
          })
        : [],
    [load, carrierRecord, broker, trucks, drivers, now]
  );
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
    };
  }, [load, sheet, broker, carrierReady, allLoads, problems, documents, invoiceForLoad, checkItems]);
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

  const back = (
    <Link href="/loads" className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300">
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      All loads
    </Link>
  );

  if (error) {
    return (
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6">
        {back}
        <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-400">{error}</p>
      </main>
    );
  }
  if (!load || !ctx || !next || !sheet || !flow) return <main className="flex-1 p-6 text-sm text-slate-500">Loading load…</main>;

  /** Moves the load on as far as its checks allow, but not past `last`. */
  const moveOn = (from: LoadRecord, last: LoadStage): LoadRecord => {
    const st = sheetState(from, sheet);
    const now = { ...ctx, sheet: st.state === 'current' ? (st.acknowledged ? ('acknowledged' as const) : ('sent' as const)) : st.state };
    let moved = from;
    for (let i = 0; i < 4; i++) {
      const to = getNextAction({ ...now, load: moved }).canMoveTo;
      if (!to || bookingStageIndex(to) > bookingStageIndex(last)) break;
      moved = { ...moved, stage: to };
    }
    return moved;
  };

  /** Saves, and keeps the stage up to date inside the current step. Going to the next step stays your decision. */
  const save = (fields: Partial<LoadFields>, reason: string) => {
    if (fields.stage || isExceptionStage(load.stage) || load.stage === 'paid') return saveOnly(fields, reason);
    const { stage } = moveOn({ ...load, ...fields }, stepOfStage(load).stages.at(-1)!);
    return saveOnly(stage === load.stage ? fields : { ...fields, stage }, reason);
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
  const docs = getLoadDocuments(load);
  const driver = drivers.find((d) => d.id === load.driverId);

  const name = yourName.trim();
  // 0 = every step is closed.
  const openStep = (pickedStep ?? (load.stage === 'paid' ? 0 : flow.current)) || null;

  const openTab = (nextTab: Tab) => {
    setTab(nextTab);
    if (nextTab === 'route') setRouteOpened(true);
  };
  /** Scrolls to a card or a task after it is on the page. */
  const goTo = (elementId: string) =>
    setTimeout(() => {
      const el = document.getElementById(elementId);
      el?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }, 60);

  const showTask = (t: { id: string; step: number }) => {
    setPickedStep(t.step);
    setOpenTask(t.id);
    goTo(`task-${t.id}`);
  };

  const openTool = (tool: Tool) => {
    if (tool === 'route' || tool === 'documents') return openTab(tool);
    if (tool === 'details') return router.push(`/loads/${load.id}/edit`);
    if (tool === 'carrier') return router.push(load.carrierId ? `/carriers?id=${load.carrierId}` : '/carriers');
    if (tool === 'problems') router.push(`/problems?new=1&load=${load.id}`);
  };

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
    } catch (e) {
      setActionError(`Not saved: ${e instanceof Error ? e.message.replace(/\.+$/, '') : 'unknown error'}. Try again.`);
    } finally {
      setBusy(false);
    }
  };

  /** The button under the current step: on to the first stage of the next step. */
  const rule = stepOfStage(load);
  const ahead = isExceptionStage(load.stage) || load.stage === 'paid' ? load : moveOn(load, WORKFLOW.find((x) => x.id === rule.id + 1)?.stages[0] ?? 'paid');
  const aheadStep = stepOfStage(ahead);
  const moveLabel =
    // The truck is only "going to pickup" when the driver says so (Tracking).
    ahead.stage === load.stage || load.stage === 'driver_sheet_sent'
      ? null
      : ahead.stage === 'booked'
        ? 'All checked: mark it as booked'
        : ahead.stage === 'paid'
          ? 'Close the load'
          : aheadStep.id > flow.current
            ? `Go to step ${aheadStep.id}: ${aheadStep.title}`
            : 'Go on';
  const doNow = flow.delayed[0] ?? flow.now[0] ?? (moveLabel ? null : flow.missing[0]) ?? null;
  const finishStep = () => {
    setPickedStep(null);
    setOpenTask(null);
    void saveOnly({ stage: ahead.stage }, `Step “${rule.title}” finished`).then(() => goTo(`step-${aheadStep.id}`));
  };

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

  /** A tracking update typed by the dispatcher from the Progress tab (no live GPS). */
  const quickTrack = (status: TrackingStatus, location: string, eta: string) => {
    const def = TRACKING_STATUSES.find((t) => t.id === status);
    const at = new Date().toISOString();
    const update: TrackingUpdate = {
      id: crypto.randomUUID(), at, recordedAt: at, by: name, status,
      stopIndex: def?.stopType ? currentStopIndex(c, load.tracking, def.stopType) : null,
      source: 'dispatcher', location: location.trim(), eta: eta.trim(), note: '', brokerUpdated: false,
    };
    saveTracking(addUpdate(load.tracking, update), `Tracking: ${def?.label ?? 'Check call'}${location.trim() ? ` at ${location.trim()}` : ''}${eta.trim() ? `, ETA ${eta.trim()}` : ''}`, status === 'check_call' ? undefined : status);
  };
  const progressSteps = buildProgress(load, documents);
  const reminders = progressReminders(load, progressSteps, new Date(now));

  const workStage = isExceptionStage(load.stage) ? load.stageBeforeException ?? 'found' : load.stage;

  /** The form that belongs to a task, shown right inside it. */
  const renderTool = (tool: Tool): ReactNode => {
    const wait = (n: number) => <p className="font-medium">First finish step {n}: {flow.steps[n - 1].title}.</p>;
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
      case 'carrier_ok':
        if (['invoiced', 'paid', 'cancelled', 'tonu'].includes(load.stage)) return null;
        return (
          <CarrierOkCard
            key={`${load.carrierApproval?.at ?? 'none'}`}
            load={load}
            yourName={yourName}
            busy={busy}
            onDecide={(approval) =>
              void save(
                carrierDecisionFields(load, approval),
                approval.decision === 'approved'
                  ? `Carrier OK: approved by ${approval.carrierPerson}`
                  : approval.decision === 'rejected'
                    ? `Carrier rejected the load (${approval.carrierPerson})${approval.conditions ? `: ${approval.conditions}` : ''}`
                    : `Carrier asked: ${approval.conditions}`
              )
            }
          />
        );
      case 'packet':
        return <PacketCard load={load} broker={broker ? { ...broker, ...withBrokerDefaults(broker) } : null} busy={busy} yourName={yourName} onStatus={setPacket} />;
      case 'rc':
        if (['cancelled', 'tonu', 'carrier_rejected'].includes(load.stage)) return null;
        return <RcCheckCard load={load} yourName={yourName} busy={busy} onSave={(rcCheck, reason) => void save({ rcCheck }, reason)} />;
      case 'sheet':
        if (bookingStageIndex(workStage) < bookingStageIndex('booked')) return wait(3);
        if (['invoiced', 'paid'].includes(load.stage)) return null;
        return <DriverSheetCard load={load} sheet={sheet} yourName={yourName} busy={busy} onSave={(driverSheet, reason) => void save({ driverSheet }, reason)} />;
      case 'hours':
        return <HoursCard load={load} yourName={yourName} busy={busy} onSave={(hos) => void save({ hos }, 'Driver’s hours written down')} />;
      case 'tracking':
        if (bookingStageIndex(workStage) < bookingStageIndex('driver_sheet_sent')) return wait(4);
        if (bookingStageIndex(workStage) > bookingStageIndex('delivered')) return null;
        return <TrackingCard load={load} yourName={yourName} busy={busy} onSave={saveTracking} />;
      case 'bol':
        if (bookingStageIndex(workStage) < bookingStageIndex('going_to_pickup')) return wait(5);
        return <BolCheckForm key={load.tracking?.bol?.checkedAt ?? 'new'} load={load} log={load.tracking ?? emptyTracking()} yourName={yourName} busy={busy} onSave={saveTracking} />;
      case 'invoice':
        if (['cancelled', 'carrier_rejected'].includes(load.stage)) return null;
        if (!invoiceForLoad && bookingStageIndex(workStage) < bookingStageIndex('delivered')) return wait(8);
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
            onSaved={invoiceSaved}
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

  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-4 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {back}
        <label className="flex items-center gap-2 text-sm">
          <span className="font-semibold">Your name</span>
          <input
            value={yourName}
            onChange={(e) => {
              setTypedName(e.target.value);
              saveDispatcherName(e.target.value);
            }}
            placeholder="Saved with each tick"
            className="w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
          />
        </label>
      </div>

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Load {load.brokerLoadNumber || '(no load # yet)'}</h1>
          <StatusPill tone={stageTone(load.stage)}>{stageLabel(load.stage)}</StatusPill>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {routeSummary(c)} · {load.brokerName || 'Broker unknown'} · {load.carrierName || 'carrier not linked'}
          {load.truckLabel && ` · ${load.truckLabel}`} · {driver ? driver.name : 'no driver yet'}
        </p>
      </header>

      {actionError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{actionError}</p>}

      <nav aria-label="Load views" className="-mx-4 overflow-x-auto border-b border-slate-200 px-4 sm:mx-0 sm:px-0 dark:border-slate-800">
        <div className="flex min-w-max gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => openTab(t.id)}
              className={`min-h-[44px] border-b-2 px-3 text-sm font-semibold ${tab === t.id ? 'border-blue-600 text-blue-700 dark:text-blue-300' : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </nav>

      {tab === 'steps' && (
        <>
          <DoNow next={next} stage={load.stage} task={doNow} onOpen={showTask} moveLabel={moveLabel} onMove={finishStep} busy={busy} />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
            <LoadGuide
              flow={flow}
              stage={load.stage}
              openStep={openStep}
              onOpenStep={(n) => { setPickedStep(n ?? 0); setOpenTask(null); if (n) goTo(`step-${n}`); }}
              openTask={openTask}
              onOpenTask={setOpenTask}
              moveLabel={moveLabel}
              onMove={finishStep}
              notes={load.timeline}
              docs={documents}
              actions={actions}
              renderTool={renderTool}
            />
            <aside className="flex flex-col gap-4">
              <ContactsCard load={load} />
              <LoadProblemsCard loadId={load.id} problems={problems} />
              <Link
                href={`/problems/solver?load=${encodeURIComponent(load.id)}&loadNumber=${encodeURIComponent(load.brokerLoadNumber)}`}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
              >
                Something went wrong? Open the problem solver
              </Link>
            </aside>
          </div>
        </>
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

      {tab === 'progress' && (
        <ProgressPanel
          load={load}
          steps={progressSteps}
          reminders={reminders}
          sheet={sheet}
          busy={busy}
          canWrite={Boolean(name)}
          onTrack={quickTrack}
          onMark={(stepId, done) => {
            const checks = { ...load.checks };
            const key = `${MARK_PREFIX}${stepId}`;
            if (done) checks[key] = { by: name, at: new Date().toISOString() };
            else delete checks[key];
            void save({ checks }, done ? `Progress: ${stepId.replace(/_/g, ' ')}` : `Progress undone: ${stepId.replace(/_/g, ' ')}`);
          }}
        />
      )}

      {tab === 'closing' && (
        <div className="max-w-3xl">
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
        </div>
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
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <SectionCard title="Documents for this load" subtitle="What this load needs, and what is on file.">
            <ul className="flex flex-col divide-y divide-slate-100 text-sm dark:divide-slate-800">
              {docs.map((d) => {
                const signed = d.type === 'rate_confirmation' ? docState(documents, 'rate_confirmation_signed') : 'missing';
                const st = signed === 'missing' ? docState(documents, d.type) : signed;
                // The driver sheet and the invoice are made in the app, so they count without an upload.
                const madeHere =
                  d.type === 'driver_sheet' && load.driverSheet?.versions.length
                    ? `Sent v${load.driverSheet.versions.at(-1)!.version}${load.driverSheet.acknowledgedVersion ? ' · confirmed' : ''}`
                    : d.type === 'invoice' && invoiceForLoad?.sentAt
                      ? `Sent ${invoiceForLoad.invoiceNumber}`
                      : d.type === 'invoice' && invoiceForLoad
                        ? 'Draft (not sent)'
                        : null;
                return (
                  <li key={d.type} className="flex items-center justify-between gap-3 py-2">
                    <span>{d.label}</span>
                    {st === 'missing' && madeHere ? (
                      <StatusPill tone={madeHere.startsWith('Draft') ? 'amber' : 'green'}>{madeHere}</StatusPill>
                    ) : st !== 'missing' ? (
                      <StatusPill tone={DOC_STATUS_TONE[st]}>{DOC_STATUS_LABELS[st]}</StatusPill>
                    ) : d.neededNow ? (
                      <StatusPill tone="red">{d.type === 'pod' ? 'POD pending' : 'Missing'}</StatusPill>
                    ) : (
                      <StatusPill tone="slate">Needed later</StatusPill>
                    )}
                  </li>
                );
              })}
            </ul>
          </SectionCard>
          <DocumentsPanel ownerType="load" ownerId={load.id} yourName={yourName} title="Load files" onChange={setDocuments} />
          <div className="lg:col-span-2">
            <DocumentGuide load={load} docs={documents} />
          </div>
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
