'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ArrowLeft, MessageSquarePlus, PhoneCall } from 'lucide-react';
import { SectionCard } from '@/components/ui/Controls';
import { StatusPill } from '@/components/records/RecordParts';
import { fetchActivity, fetchRecord, fetchRecords, saveChanges } from '@/lib/api';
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
import type { LoadFields, LoadRecord, LoadStage, TimelineNote, TrackingLog, TrackingStatus } from '@/types/loadRecord';
import { stageTone } from './LoadsPage';
import { CarrierOkCard, RcCheckCard } from './BookingCards';
import { DriverSheetCard, sheetForLoad } from './DriverSheet';
import { TrackingCard } from './TrackingCard';
import { TRACKING_STATUSES } from '@/lib/tracking';
import { LoadProblemsCard } from './LoadProblemsCard';
import { DOC_STATUS_TONE, DocumentsPanel } from '@/components/documents/DocumentsPanel';
import { DOC_STATUS_LABELS, docState } from '@/lib/documents';
import type { DocumentRecord } from '@/types/document';
import type { Invoice } from '@/types/invoice';
import { InvoiceCard } from '@/components/invoices/InvoiceCard';
import { invoiceState } from '@/lib/invoices';
import { blockingProblems } from '@/lib/problems';
import type { Problem } from '@/types/problem';
import { sheetState } from '@/lib/driverSheet';
import { loadDispatcherPhone } from '@/lib/storage';
import { AssignmentCard, ChangeStageCard, ContactsCard, NextActionBox, StageBar, StageChecklist } from './LoadSidePanel';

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

  useEffect(() => {
    fetchRecord<LoadRecord>('loads', id)
      .then((l) => setLoad(withLoadDefaults(l)))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not open this load.'));
    fetchActivity({ collection: 'loads', recordId: id, limit: 200 }).then(setActivity).catch(() => setActivity([]));
    Promise.all([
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
        setInvoices(invs);
        setAllDocuments(allDocs);
        setProblems(probs.filter((p) => p.loadId === id));
        setAllLoads(loads.map((l) => withLoadDefaults(l)));
        setBrokers(b);
        setCarriers(c);
        setTrucks(t);
        setDrivers(d);
      })
      .catch(() => undefined);
  }, [id]);

  /** Saves some fields of this load, with a reason for the change log. */
  const save = useCallback(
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
        setActionError(`Not saved: ${e instanceof Error ? e.message : 'unknown error'}. Try again.`);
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
    };
  }, [load, sheet, broker, carrierReady, allLoads, problems, documents, invoiceForLoad]);
  const next = useMemo(() => (ctx ? getNextAction(ctx) : null), [ctx]);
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
  if (!load || !ctx || !next || !sheet) return <main className="flex-1 p-6 text-sm text-slate-500">Loading load…</main>;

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

  const toggleCheck = (itemId: string, on: boolean) => {
    const checks = { ...load.checks };
    if (on) checks[itemId] = { by: yourName.trim(), at: new Date().toISOString() };
    else delete checks[itemId];
    void save({ checks }, on ? 'Checklist item ticked' : 'Checklist item unticked');
  };

  const moveTo = (to: LoadStage) => void save({ stage: to }, `Checklist for “${stageLabel(load.stage)}” done`);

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
      for (let i = 0; i < 4; i++) {
        const n = getNextAction({ ...ctx, load: moved });
        if (!n.canMoveTo || bookingStageIndex(n.canMoveTo) > bookingStageIndex(target)) break;
        moved = { ...moved, stage: n.canMoveTo };
      }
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

  const addNote = (kind: TimelineNote['kind']) => {
    const text = noteText.trim();
    if (!text) return;
    const note: TimelineNote = { id: crypto.randomUUID(), at: new Date().toISOString(), by: yourName.trim(), kind, text };
    void save({ timeline: [...load.timeline, note] }, kind === 'call' ? 'Call logged' : 'Note added').then(() => setNoteText(''));
  };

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

      <StageBar stage={load.stage} stageBeforeException={load.stageBeforeException} />

      {actionError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{actionError}</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        {/* Right panel first on small screens: what to do now. */}
        <aside className="flex flex-col gap-4 lg:order-2">
          <NextActionBox next={next} stage={load.stage} />
          <LoadProblemsCard loadId={load.id} problems={problems} />
          <StageChecklist ctx={ctx} next={next} yourName={yourName} busy={busy} onToggle={toggleCheck} onMove={moveTo} />
          {!['invoiced', 'paid', 'cancelled', 'tonu'].includes(load.stage) && (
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
          )}
          {(load.rcCheck || bookingStageIndex(load.stage) >= bookingStageIndex('broker_setup')) && !['cancelled', 'tonu', 'carrier_rejected'].includes(load.stage) && (
            <RcCheckCard load={load} yourName={yourName} busy={busy} onSave={(rcCheck, reason) => void save({ rcCheck }, reason)} />
          )}
          {bookingStageIndex(load.stage) >= bookingStageIndex('booked') && !['invoiced', 'paid'].includes(load.stage) && (
            <DriverSheetCard load={load} sheet={sheet} yourName={yourName} busy={busy} onSave={(driverSheet, reason) => void save({ driverSheet }, reason)} />
          )}
          {bookingStageIndex(workStage) >= bookingStageIndex('driver_sheet_sent') && bookingStageIndex(workStage) <= bookingStageIndex('delivered') && (
            <TrackingCard load={load} yourName={yourName} busy={busy} onSave={saveTracking} />
          )}
          <AssignmentCard
            load={load}
            trucks={trucks}
            drivers={drivers}
            carrierNames={carrierNames}
            busy={busy}
            onAssignTruck={assignTruck}
            onAssignDriver={(driverId) => void save({ driverId }, 'Driver assigned on the Load page')}
          />
          <ContactsCard load={load} />
          <ChangeStageCard load={load} busy={busy} onChange={changeStage} />
        </aside>

        <div className="flex flex-col gap-4 lg:order-1">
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

          {(invoiceForLoad || bookingStageIndex(workStage) >= bookingStageIndex('delivered')) && !['cancelled', 'carrier_rejected'].includes(load.stage) && (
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
          )}
          <SectionCard title="Documents for this load" subtitle="What this load needs, and what is on file.">
            <ul className="flex flex-col divide-y divide-slate-100 text-sm dark:divide-slate-800">
              {docs.map((d) => {
                const st = docState(documents, d.type);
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

          <SectionCard title="Activity" subtitle="Every call, note and change, newest first.">
            <div className="mb-4 flex flex-col gap-2">
              <label htmlFor="load-note" className="text-xs font-semibold uppercase tracking-wide text-slate-500">Add a call or note</label>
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
            <ol className="flex flex-col gap-3">
              {timeline.map((t) => (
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
      </div>
    </main>
  );
}
