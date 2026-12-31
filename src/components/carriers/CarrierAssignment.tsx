'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { CircleCheck, CircleDashed, DollarSign, FileText, Plus, Building2, Truck as TruckIcon, UserRound, type LucideIcon } from 'lucide-react';
import { DocumentsPanel } from '@/components/documents/DocumentsPanel';
import { Choice, cardClass, fieldClass, outlineClass, primaryClass } from '@/components/ui/fields';
import { RemoveButton, removeFiles } from '@/components/ui/RemoveButton';
import { useYourName } from '@/components/ui/useYourName';
import { useWorkspace } from '@/components/workspace/Workspace';
import { fetchRecords } from '@/lib/api';
import { emptyCarrierFields } from '@/lib/carrierReadiness';
import { carrierSummary, neededPapers, paperState, truckText, type PartId } from '@/lib/carrierSummary';
import { DOC_TYPE_LABELS } from '@/lib/documents';
import { EQUIPMENT_LABELS, EQUIPMENT_ORDER, emptyDriverFields, emptyPreferences, emptyTruckFields } from '@/lib/fleet';
import type { Carrier } from '@/types/carrier';
import type { DocOwnerType, DocumentRecord } from '@/types/document';
import type { Driver, Truck } from '@/types/fleet';
import { CompanyForm, CostForm, DriverForm, TruckForm } from './forms';

const ICONS: Record<PartId, LucideIcon> = { company: Building2, truck: TruckIcon, driver: UserRound, documents: FileText, cost: DollarSign };
const nameOf = (c: Carrier) => c.companyName.trim() || 'Carrier without a name';
const truckName = (t: Truck) => [t.unitNumber.trim(), truckText(t)].filter(Boolean).join(', ');
const driverName = (d: Driver) => d.name.trim() || 'Driver without a name';

function AddCarrier({ onAdded }: { onAdded: (id: string) => void }) {
  const w = useWorkspace();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem('');
    try {
      onAdded(await w.add('carriers', { ...emptyCarrierFields(), companyName: name.trim() }));
      setName('');
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'Try again.');
    }
    setBusy(false);
  };
  return (
    <form onSubmit={(e) => void add(e)} className="flex flex-wrap items-end gap-2">
      <label className="block min-w-0 flex-1 text-sm font-medium sm:min-w-64 sm:flex-none">
        <span className="mb-1 block">New carrier <span className="font-normal text-slate-500 dark:text-slate-400">(the name can wait)</span></span>
        <input value={name} autoComplete="off" onChange={(e) => setName(e.target.value)} placeholder="Company name" className={`${fieldClass} min-h-[44px]`} />
      </label>
      <button type="submit" disabled={busy} className={primaryClass}><Plus className="h-4 w-4" aria-hidden /> {busy ? 'Adding…' : 'Add carrier'}</button>
      {problem && <p role="alert" className="w-full text-sm text-red-700 dark:text-red-400">Not added: {problem}</p>}
    </form>
  );
}

export function CarrierAssignment() {
  const w = useWorkspace();
  const [yourName] = useYourName();
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [docsProblem, setDocsProblem] = useState(false);
  const [part, setPart] = useState<PartId>('company');
  const [fileOwner, setFileOwner] = useState('');
  const [problem, setProblem] = useState('');
  useEffect(() => {
    fetchRecords<DocumentRecord>('documents').then(setDocs, () => setDocsProblem(true));
  }, []);

  const c = w.carrier;
  const trucks = w.trucks.filter((t) => t.carrierId === c?.id);
  const drivers = w.drivers.filter((d) => d.carrierId === c?.id);
  const truck = w.truck ?? trucks[0] ?? null;
  const driver = w.driver ?? drivers[0] ?? null;
  const filesOf = (ids: string[]) => docs.filter((d) => ids.includes(d.ownerId));
  const drop = (ids: string[]) => setDocs((all) => all.filter((d) => !ids.includes(d.ownerId)));

  const summaryOf = (x: Carrier) => {
    const own = <T extends { id: string; carrierId: string | null }>(list: T[], first: string | null) => list.filter((r) => r.carrierId === x.id).sort((a, b) => Number(b.id === first) - Number(a.id === first));
    return carrierSummary(x, own(w.trucks, w.active.truckId), own(w.drivers, w.active.driverId), docs.filter((d) => d.ownerId === x.id));
  };

  const addTruck = async (equipment: Truck['equipment']) => {
    setProblem('');
    try {
      w.choose({ truckId: await w.add('trucks', { ...emptyTruckFields(), carrierId: c!.id, equipment }) });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Try again.');
    }
  };
  const addDriver = async () => {
    setProblem('');
    try {
      // The lowest rate told earlier for the truck is the driver's too.
      const preferences = { ...emptyPreferences(), minRatePerMile: truck?.minTargetPerTotalMile ?? null };
      w.choose({ driverId: await w.add('drivers', { ...emptyDriverFields(), carrierId: c!.id, assignedTruckId: truck?.id ?? null, preferences }) });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Try again.');
    }
  };
  const removeOne = async (list: 'trucks' | 'drivers', id: string) => {
    await removeFiles(filesOf([id]));
    drop([id]);
    await w.remove(list, id, 'Removed in Carrier Assignment');
  };
  const removeCarrier = async () => {
    const ids = [c!.id, ...trucks.map((t) => t.id), ...drivers.map((d) => d.id)];
    await removeFiles(filesOf(ids));
    drop(ids);
    for (const d of drivers) await w.remove('drivers', d.id, 'Removed with its carrier');
    for (const t of trucks) await w.remove('trucks', t.id, 'Removed with its carrier');
    await w.remove('carriers', c!.id, 'Removed in Carrier Assignment');
  };

  const owners: { key: string; type: DocOwnerType; id: string; label: string }[] = c
    ? [{ key: c.id, type: 'carrier', id: c.id, label: 'Carrier' }, ...trucks.map((t) => ({ key: t.id, type: 'truck' as const, id: t.id, label: trucks.length > 1 ? truckName(t) : 'Truck' })), ...drivers.map((d) => ({ key: d.id, type: 'driver' as const, id: d.id, label: drivers.length > 1 ? driverName(d) : 'Driver' }))]
    : [];
  const owner = owners.find((o) => o.key === fileOwner) ?? owners[0];
  const earlier = c ? [c.profile.preferredLanes && `Lanes: ${c.profile.preferredLanes}`, c.profile.statesServed && `States: ${c.profile.statesServed}`, c.profile.avoid && `Avoid: ${c.profile.avoid}`, ...trucks.map((t) => t.maxRadiusOrLanes), ...trucks.map((t) => t.returnHomeNote)].filter((x): x is string => Boolean(x?.trim())) : [];
  const filesText = (n: number) => (n === 0 ? '' : `, ${n} file${n === 1 ? '' : 's'}`);
  const addTruckRow = (
    <div className={cardClass}>
      <p className="mb-2 text-sm font-medium">{trucks.length ? 'Add another truck. What type?' : 'What type of truck?'}</p>
      <div className="flex flex-wrap gap-2">{EQUIPMENT_ORDER.map((e) => <button key={e} type="button" onClick={() => void addTruck(e)} className={outlineClass}>{EQUIPMENT_LABELS[e]}</button>)}</div>
    </div>
  );

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Carrier Assignment</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">Fill in what you know. The other tabs use it.</p>
        </div>
        {w.ready && <AddCarrier onAdded={(carrierId) => { w.choose({ carrierId }); setPart('company'); }} />}
      </div>

      {!w.ready && !w.problem && <p className="text-sm text-slate-500">Opening your carriers…</p>}
      {w.ready && w.carriers.length === 0 && <p className={cardClass}>No carriers yet. Add your first one above.</p>}
      {w.carriers.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Carriers">
          {w.carriers.map((x) => {
            const parts = summaryOf(x);
            const known = parts.filter((p) => p.missing.length === 0).length;
            const chosen = x.id === c?.id;
            return (
              <li key={x.id}>
                <button type="button" aria-pressed={chosen} onClick={() => w.choose({ carrierId: x.id })} className={`h-full w-full rounded-xl border-2 bg-white p-4 text-left dark:bg-slate-900 ${chosen ? 'border-blue-600' : 'border-slate-200 hover:border-slate-400 dark:border-slate-800'}`}>
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 font-bold">{nameOf(x)}</span>
                    {chosen && <span className="shrink-0 rounded-full bg-blue-600 px-2 py-0.5 text-xs font-semibold text-white">Active</span>}
                  </span>
                  <span className="mt-1 block text-sm">{parts.find((p) => p.id === 'truck')!.answer === 'Unknown' ? 'Truck unknown' : parts.find((p) => p.id === 'truck')!.answer}</span>
                  <span className="mt-2 flex items-center gap-1" aria-label={`${known} of ${parts.length} parts complete`}>
                    {parts.map((p) => <span key={p.id} className={`h-1.5 flex-1 rounded-full ${p.missing.length === 0 ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'}`} />)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {w.carriers.length > 0 && !c && <p className="mt-4 text-sm">Pick a carrier to see or change its details.</p>}

      {c && (
        <section className="mt-6" aria-label={nameOf(c)}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">{nameOf(c)}</h2>
            <RemoveButton key={c.id} what={nameOf(c)} also={`Its details${trucks.length ? `, ${trucks.length} truck${trucks.length === 1 ? '' : 's'}` : ''}${drivers.length ? `, ${drivers.length} driver${drivers.length === 1 ? '' : 's'}` : ''}${filesText(filesOf([c.id, ...trucks.map((t) => t.id), ...drivers.map((d) => d.id)]).length)} will be removed. Loads stay.`} onRemove={removeCarrier} />
          </div>

          <div role="tablist" aria-label="Carrier details" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {summaryOf(c).map((p) => {
              const Icon = ICONS[p.id];
              const complete = p.missing.length === 0;
              return (
                <button key={p.id} type="button" role="tab" aria-selected={part === p.id} onClick={() => setPart(p.id)} className={`rounded-xl border-2 p-3 text-left ${part === p.id ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40' : 'border-slate-200 bg-white hover:border-slate-400 dark:border-slate-800 dark:bg-slate-900'}`}>
                  <span className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4 shrink-0" aria-hidden /> {p.title}</span>
                  <span className="mt-1 block font-bold break-words">{p.answer}</span>
                  <span className="mt-1 flex items-start gap-1 text-xs text-slate-600 dark:text-slate-300">
                    {complete ? <CircleCheck className="mt-px h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden /> : <CircleDashed className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />}
                    {complete ? 'Complete' : `Missing: ${p.missing.join(', ')}`}
                  </span>
                </button>
              );
            })}
          </div>

          <div role="tabpanel" className="mt-4 flex flex-col gap-4">
            {problem && <p role="alert" className="text-sm text-red-700 dark:text-red-400">Not added: {problem}</p>}
            {part === 'company' && <CompanyForm key={c.id} carrier={c} />}

            {part === 'truck' && (
              <>
                {trucks.length > 1 && <Choice label="Which truck?" value={truck?.id ?? null} options={trucks.map((t) => ({ value: t.id, label: truckName(t) }))} onChange={(truckId) => w.choose({ truckId })} />}
                {truck && <TruckForm key={truck.id} truck={truck} />}
                {addTruckRow}
                {truck && <div className="flex justify-end"><RemoveButton key={truck.id} what={`truck ${truckName(truck)}`} also={`The truck${filesText(filesOf([truck.id]).length)} will be removed.`} onRemove={() => removeOne('trucks', truck.id)} /></div>}
              </>
            )}

            {part === 'driver' && (
              <>
                {drivers.length > 1 && <Choice label="Which driver?" value={driver?.id ?? null} options={drivers.map((d) => ({ value: d.id, label: driverName(d) }))} onChange={(driverId) => w.choose({ driverId })} />}
                {earlier.length > 0 && <p className="rounded-xl bg-slate-100 p-4 text-sm dark:bg-slate-800"><strong>Said on earlier calls:</strong> {earlier.join(' · ')}</p>}
                {driver ? <DriverForm key={driver.id} driver={driver} /> : <p className={cardClass}>No driver yet. If the owner drives, add the owner here.</p>}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <button type="button" onClick={() => void addDriver()} className={drivers.length ? outlineClass : primaryClass}><Plus className="h-4 w-4" aria-hidden /> {drivers.length ? 'Add another driver' : 'Add driver'}</button>
                  {driver && <RemoveButton key={driver.id} what={driverName(driver)} also={`The driver${filesText(filesOf([driver.id]).length)} will be removed.`} onRemove={() => removeOne('drivers', driver.id)} />}
                </div>
              </>
            )}

            {part === 'documents' && owner && (
              <>
                {docsProblem && <p role="alert" className="text-sm text-red-700 dark:text-red-400">The files could not be read. Reload the page to try again.</p>}
                <div className={cardClass}>
                  <h3 className="mb-2 font-bold">Papers brokers ask for</h3>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {neededPapers(c).map((type) => {
                      const state = paperState(c, docs.filter((d) => d.ownerId === c.id), type);
                      const saved = c.documents[type as keyof Carrier['documents']];
                      return (
                        <li key={type} className="flex min-h-[44px] items-center gap-2 rounded-lg bg-slate-50 px-3 text-sm dark:bg-slate-800/60">
                          {state === 'have' ? <CircleCheck className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden /> : <CircleDashed className="h-5 w-5 shrink-0 text-slate-500" aria-hidden />}
                          <span className="flex-1 font-medium">{DOC_TYPE_LABELS[type]}</span>
                          <span>{{ have: 'Here', expired: 'Expired', asked: 'Asked for', missing: 'Missing' }[state]}</span>
                          {(state === 'missing' || state === 'asked') && saved && (
                            <button type="button" onClick={() => w.edit('carriers', c.id, (now) => ({ documents: { ...now.documents, [type]: { ...saved, status: state === 'asked' ? 'missing' : 'requested' } } }))} className="min-h-[44px] px-1 font-semibold text-blue-700 underline dark:text-blue-300">{state === 'asked' ? 'Not asked' : 'I asked for it'}</button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
                {owners.length > 1 && <Choice label="Files of" value={owner.key} options={owners.map((o) => ({ value: o.key, label: o.label }))} onChange={setFileOwner} />}
                <DocumentsPanel
                  key={owner.key}
                  ownerType={owner.type}
                  ownerId={owner.id}
                  yourName={yourName}
                  title={`Files: ${owner.label}`}
                  onChange={(mine) => {
                    const changed = mine.length !== filesOf([owner.id]).length;
                    setDocs((all) => [...all.filter((d) => d.ownerId !== owner.id), ...mine]);
                    // The server also marks the paper as received on the carrier.
                    if (changed && owner.type === 'carrier') void w.refresh();
                  }}
                />
              </>
            )}

            {part === 'cost' && <CostForm key={c.id} carrier={c} />}
          </div>
        </section>
      )}
    </main>
  );
}
