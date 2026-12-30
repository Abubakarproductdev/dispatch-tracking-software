'use client';

import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, Check, Copy, Printer, Send } from 'lucide-react';
import { SectionCard } from '@/components/ui/Controls';
import { StatusPill } from '@/components/records/RecordParts';
import { fetchRecord, fetchRecords } from '@/lib/api';
import { GPS_LINE, HILL_LINE, buildDriverSheet, sheetFingerprint, sheetState, sheetToText, type DriverSheet } from '@/lib/driverSheet';
import { withLoadDefaults } from '@/lib/loads';
import { loadDispatcherName, loadDispatcherPhone, saveDispatcherPhone } from '@/lib/storage';
import type { Carrier } from '@/types/carrier';
import type { Driver } from '@/types/fleet';
import type { DriverSheetLog, LoadRecord, SheetVersion } from '@/types/loadRecord';

const noSubscribe = () => () => undefined;
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const fieldClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950';
const METHOD_LABELS: Record<SheetVersion['method'], string> = { text: 'Text message', email: 'Email', app: 'Tracking / driver app', printed: 'Printed / handed over' };

/** Builds the sheet for a load from its linked carrier and driver. */
export function sheetForLoad(load: LoadRecord, carrier: Carrier | undefined, driver: Driver | undefined, dispatcherName: string, dispatcherPhone: string): DriverSheet {
  return buildDriverSheet(load, {
    carrierPhone: carrier?.phone ?? '',
    carrierAfterHours: carrier?.afterHoursContact ?? '',
    dispatcherName,
    dispatcherPhone,
    driverName: driver?.name ?? '',
    driverPhone: driver?.phone ?? '',
  });
}

/** Card on the Load page: send the sheet, record versions, and the driver's "received it". */
export function DriverSheetCard({
  load,
  sheet,
  yourName,
  busy,
  onSave,
}: {
  load: LoadRecord;
  sheet: DriverSheet;
  yourName: string;
  busy: boolean;
  onSave: (driverSheet: DriverSheetLog, reason: string) => void;
}) {
  const [method, setMethod] = useState<SheetVersion['method']>('text');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const savedPhone = useSyncExternalStore(noSubscribe, loadDispatcherPhone, () => '');
  const [typedPhone, setTypedPhone] = useState<string | null>(null);
  const phone = typedPhone ?? savedPhone;

  const state = sheetState(load, sheet);
  const log: DriverSheetLog = load.driverSheet ?? { versions: [], acknowledgedVersion: null, acknowledgedAt: null, acknowledgedBy: '' };
  const nextVersion = log.versions.length + 1;
  const unknownCount = JSON.stringify(sheet).split('"Unknown"').length - 1;

  const send = () => {
    if (!yourName.trim()) return setError('Enter your name at the top of the page first.');
    if (!load.driverId) return setError('Pick the driver first (in “Carrier, truck & driver”).');
    setError(null);
    const v: SheetVersion = { version: nextVersion, fingerprint: sheetFingerprint(sheet), sentAt: new Date().toISOString(), sentBy: yourName.trim(), method };
    onSave({ ...log, versions: [...log.versions, v] }, `Driver sheet version ${v.version} sent (${METHOD_LABELS[method]})`);
  };

  const acknowledge = () => {
    if (!yourName.trim()) return setError('Enter your name at the top of the page first.');
    if (state.state !== 'current') return;
    setError(null);
    onSave(
      { ...log, acknowledgedVersion: state.version.version, acknowledgedAt: new Date().toISOString(), acknowledgedBy: yourName.trim() },
      `Driver confirmed they received sheet version ${state.version.version}`
    );
  };

  const copy = async () => {
    await navigator.clipboard.writeText(sheetToText(sheet, state.state === 'current' ? state.version.version : nextVersion));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <SectionCard title="Driver dispatch sheet" subtitle="Carrier pay is never on it.">
      <div className="flex flex-col gap-3 text-sm">
        {state.state === 'not_sent' && <StatusPill tone="slate">Not sent yet</StatusPill>}
        {state.state === 'current' && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-900 dark:bg-emerald-950/40">
            <p className="font-semibold text-emerald-800 dark:text-emerald-300">
              Version {state.version.version} is the latest · {state.acknowledged ? 'driver confirmed it' : 'driver has not confirmed yet'}
            </p>
            <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80">
              Sent {when(state.version.sentAt)} by {state.version.sentBy} · {METHOD_LABELS[state.version.method]}
              {state.acknowledged && log.acknowledgedAt && ` · confirmed ${when(log.acknowledgedAt)}`}
            </p>
          </div>
        )}
        {state.state === 'outdated' && (
          <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <p className="font-semibold">The load changed after version {state.version.version} was sent.</p>
            <p className="text-xs">Send version {nextVersion} so the driver has the latest details, then get them to confirm it.</p>
          </div>
        )}
        {unknownCount > 0 && (
          <p className="text-xs text-amber-700 dark:text-amber-300">{unknownCount} detail{unknownCount === 1 ? '' : 's'} on the sheet say “Unknown”. Fill them in on the Call Desk if you can.</p>
        )}

        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Your phone (printed on the sheet)</span>
          <input
            value={phone}
            onChange={(e) => {
              setTypedPhone(e.target.value);
              saveDispatcherPhone(e.target.value);
            }}
            placeholder="e.g. (555) 010-2000"
            className={fieldClass}
          />
        </label>

        <div className="flex flex-wrap gap-2">
          <Link
            href={`/loads/${load.id}/sheet`}
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" aria-hidden /> Open / print sheet
          </Link>
          <button type="button" onClick={() => void copy()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
            {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} {copied ? 'Copied' : 'Copy as text'}
          </button>
        </div>

        {state.state !== 'current' && (
          <div className="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <label className="flex min-w-40 flex-1 flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sent by</span>
              <select value={method} onChange={(e) => setMethod(e.target.value as SheetVersion['method'])} className={fieldClass}>
                {Object.entries(METHOD_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" disabled={busy} onClick={send} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
              <Send className="h-4 w-4" aria-hidden /> I sent version {nextVersion} to the driver
            </button>
          </div>
        )}
        {state.state === 'current' && !state.acknowledged && (
          <button type="button" disabled={busy} onClick={acknowledge} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
            <Check className="h-4 w-4" aria-hidden /> Driver received it
          </button>
        )}
        {error && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{error}</p>}
      </div>
    </SectionCard>
  );
}

/** The full, printable sheet page (/loads/[id]/sheet). */
export function DriverSheetPage({ id }: { id: string }) {
  const [data, setData] = useState<{ load: LoadRecord; carrier?: Carrier; driver?: Driver } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const name = useSyncExternalStore(noSubscribe, loadDispatcherName, () => '');
  const phone = useSyncExternalStore(noSubscribe, loadDispatcherPhone, () => '');

  useEffect(() => {
    Promise.all([fetchRecord<LoadRecord>('loads', id), fetchRecords<Carrier>('carriers'), fetchRecords<Driver>('drivers')])
      .then(([l, carriers, drivers]) => {
        const load = withLoadDefaults(l);
        setData({ load, carrier: carriers.find((c) => c.id === load.carrierId), driver: drivers.find((d) => d.id === load.driverId) });
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load'));
  }, [id]);

  if (error) return <main className="flex-1 p-6 text-sm text-red-700">{error}</main>;
  if (!data) return <main className="flex-1 p-6 text-sm text-slate-500">Loading sheet…</main>;

  const sheet = sheetForLoad(data.load, data.carrier, data.driver, name, phone);
  const st = sheetState(data.load, sheet);
  const version = st.state === 'current' ? st.version.version : (data.load.driverSheet?.versions.length ?? 0) + 1;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 bg-white px-6 py-6 text-slate-900">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link href={`/loads/${id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back to the load
        </Link>
        <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white">
          <Printer className="h-4 w-4" aria-hidden /> Print / save as PDF
        </button>
      </div>
      {st.state !== 'current' && (
        <p className="no-print mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          This is version {version}. It is not recorded as sent yet: after sending it, press “I sent version {version} to the driver” on the Load page.
        </p>
      )}
      <SheetBody sheet={sheet} version={version} />
    </main>
  );
}

function SheetBody({ sheet, version }: { sheet: DriverSheet; version: number }) {
  const row = (label: string, value: string) => (
    <div>
      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      <p className="font-medium">{value}</p>
    </div>
  );
  return (
    <article className="flex flex-col gap-5 text-sm">
      <header className="flex items-end justify-between border-b-2 border-slate-900 pb-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Driver dispatch sheet</p>
          <h1 className="text-2xl font-bold">Load {sheet.loadNumber}</h1>
        </div>
        <p className="text-sm font-semibold">Version {version}</p>
      </header>

      <section className="grid grid-cols-2 gap-3">
        {row('Driver', `${sheet.driver.name} · ${sheet.driver.phone}`)}
        {row('Truck', sheet.truck)}
        {row('Carrier', `${sheet.carrier.name} · ${sheet.carrier.phone}`)}
        {row('Carrier after hours', sheet.carrier.afterHours)}
        {row('Dispatcher', `${sheet.dispatcher.name} · ${sheet.dispatcher.phone}`)}
        {row('Broker', `${sheet.broker.name} · ${sheet.broker.contact} · ${sheet.broker.phone}`)}
      </section>

      <section className="flex flex-col gap-3">
        {sheet.stops.map((s) => (
          <div key={s.number} className="break-inside-avoid rounded-lg border border-slate-300 p-3">
            <p className="font-bold">
              {s.number}. {s.kind.toUpperCase()}: {s.facility}
            </p>
            <p>
              {s.address}
              {s.mapUrl && (
                <a href={s.mapUrl} target="_blank" rel="noreferrer" className="no-print ml-2 text-blue-700 underline">
                  Map
                </a>
              )}
            </p>
            <p className="font-semibold">{s.time}</p>
            <p>{s.appointment}</p>
            <p>
              Ref / PU #: {s.reference} · Contact: {s.contact}
            </p>
            {s.notes && <p>Notes: {s.notes}</p>}
          </div>
        ))}
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {row('Commodity', sheet.freight.commodity)}
        {row('Weight', sheet.freight.weight)}
        {row('Pallets', sheet.freight.pallets)}
        {row('Pieces', sheet.freight.pieces)}
        {row('Equipment', sheet.freight.equipment)}
      </section>

      {sheet.rules.length > 0 && (
        <section className="break-inside-avoid">
          <h2 className="mb-1 font-bold uppercase">Special rules</h2>
          <ul className="list-disc pl-5">
            {sheet.rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </section>
      )}
      {sheet.tracking.length > 0 && (
        <section className="break-inside-avoid">
          <h2 className="mb-1 font-bold uppercase">Tracking</h2>
          <ul className="list-disc pl-5">
            {sheet.tracking.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </section>
      )}
      {sheet.route && (
        <section className={`rounded-lg border-2 p-3 ${sheet.route.limits.length ? 'border-red-600' : 'border-slate-300'}`}>
          <h2 className="font-bold uppercase">Route</h2>
          <p className="text-xs">Checked {when(sheet.route.checkedAt)}</p>
          <p className="my-1 text-base font-bold">{sheet.route.name}{sheet.route.miles !== null && `, ${sheet.route.miles.toLocaleString('en-US')} miles`}, about {sheet.route.driving} of driving</p>
          <ul className="list-disc pl-5">
            {sheet.route.limits.map((r) => <li key={r} className="font-bold text-red-700">Not allowed for this truck: {r}</li>)}
            {sheet.route.trouble.map((r) => <li key={r}>{r}</li>)}
            <li className="font-semibold">{GPS_LINE}</li>
          </ul>
          {sheet.route.hills && (
            <div className="mt-3">
              <h3 className="font-bold">Hills <span className="font-normal">(miles from the pickup, worked out from map heights)</span></h3>
              <ul className="list-disc pl-5">
                <li>{sheet.route.hills.summary}</li>
                {(sheet.route.hills.steep.length ? sheet.route.hills.steep : ['No long steep hill found.']).map((r) => <li key={r}>{r}</li>)}
                {sheet.route.hills.more > 0 && <li>And {sheet.route.hills.more} smaller steep part{sheet.route.hills.more === 1 ? '' : 's'}.</li>}
                <li className="font-semibold">{HILL_LINE}</li>
              </ul>
            </div>
          )}
          {sheet.route.chains.length > 0 && (
            <div className="mt-3">
              <h3 className="font-bold">Snow chains <span className="font-normal">(rules change, signs decide)</span></h3>
              <ul className="list-disc pl-5">{sheet.route.chains.map((c) => <li key={c.state}><strong>{c.state}:</strong> {c.rule}</li>)}</ul>
            </div>
          )}
          {sheet.route.roads.length > 0 && <p className="mt-3 break-words"><strong>Road conditions, or call 511:</strong> {sheet.route.roads.map((r) => `${r.state} ${r.href.replace(/^https:\/\/(www\.)?|\/$/g, '')}`).join(', ')}</p>}
        </section>
      )}
      {sheet.weather && (
        <section className={`break-inside-avoid rounded-lg border-2 p-3 ${sheet.weather.level === 'red' ? 'border-red-600' : sheet.weather.level === 'amber' ? 'border-amber-500' : 'border-slate-300'}`}>
          <h2 className="mb-1 font-bold uppercase">Weather on the route</h2>
          <p className="text-xs">Checked {new Date(sheet.weather.checkedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · {sheet.weather.route}</p>
          <ul className="list-disc pl-5">
            {(sheet.weather.warnings.length ? sheet.weather.warnings : ['No weather warnings on the route at the time of the check.']).map((r) => (
              <li key={r}>{r}</li>
            ))}
            {sheet.weather.advice.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p className="mt-1 text-xs">Weather can change. A forecast does not mean the road is open or safe: check the state 511 / DOT site and drive to conditions.</p>
        </section>
      )}
      <section className="break-inside-avoid rounded-lg border-2 border-slate-900 p-3">
        <h2 className="mb-1 font-bold uppercase">Remember</h2>
        <ul className="list-disc pl-5 font-medium">
          {sheet.reminders.map((r) => (
            <li key={r}>{r}</li>
          ))}
          <li>If the weather or road is dangerous, stop in a safe place and call dispatch. No appointment is worth an accident.</li>
        </ul>
      </section>
    </article>
  );
}
