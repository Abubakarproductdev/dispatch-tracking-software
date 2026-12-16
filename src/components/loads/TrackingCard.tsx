'use client';

import { useState } from 'react';
import { AlarmClock, CheckCircle2, PhoneCall } from 'lucide-react';
import { SectionCard } from '@/components/ui/Controls';
import { useNow } from '@/components/ui/useNow';
import {
  addUpdate,
  SOURCE_LABELS,
  STATUS_LABELS,
  TRACKING_STATUSES,
  bolMissing,
  bolProblems,
  checkCallStatus,
  currentStopIndex,
  durationText,
  emptyTracking,
  hasStatus,
  stopWait,
} from '@/lib/tracking';
import type { BolCheck, LoadRecord, TrackingLog, TrackingStatus, TrackingUpdate, UpdateSource } from '@/types/loadRecord';

const fieldClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950';
const labelClass = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500';
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
/** ISO (UTC) → value for <input type="datetime-local"> in this computer's time. */
const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);
const num = (v: string) => {
  const clean = v.replace(/[,\s]/g, '');
  return clean === '' || !Number.isFinite(Number(clean)) ? null : Number(clean);
};

export function TrackingCard({
  load,
  yourName,
  busy,
  onSave,
}: {
  load: LoadRecord;
  yourName: string;
  busy: boolean;
  /** `status` is set when the change is a new status update (so the page can move the stage on). */
  onSave: (tracking: TrackingLog, reason: string, status?: TrackingStatus) => void;
}) {
  const now = useNow();
  const log = load.tracking ?? emptyTracking();
  const c = load.call;
  const [whenText, setWhenText] = useState('');
  const [source, setSource] = useState<UpdateSource>('driver_call');
  const [location, setLocation] = useState('');
  const [eta, setEta] = useState('');
  const [note, setNote] = useState('');
  const [brokerUpdated, setBrokerUpdated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const record = (status: TrackingStatus) => {
    if (!yourName.trim()) return setError('Enter your name at the top of the page first.');
    const def = TRACKING_STATUSES.find((s) => s.id === status);
    if (status !== 'check_call' && !location.trim() && def?.stopType === null) return setError('Enter where the driver is (city, state or mile marker).');
    setError(null);
    const at = fromLocalInput(whenText) ?? new Date().toISOString();
    const stopIndex = def?.stopType ? currentStopIndex(c, log, def.stopType) : null;
    const stop = stopIndex !== null ? c.stops[stopIndex] : null;
    const u: TrackingUpdate = {
      id: crypto.randomUUID(),
      at,
      recordedAt: new Date().toISOString(),
      by: yourName.trim(),
      status,
      stopIndex,
      source,
      location: location.trim() || (stop ? [stop.facilityName, stop.city, stop.state].filter((x) => x.trim()).join(', ') : ''),
      eta: eta.trim(),
      note: note.trim(),
      brokerUpdated,
    };
    onSave(addUpdate(log, u), `${STATUS_LABELS[status]} (${SOURCE_LABELS[source]}${u.location ? `, ${u.location}` : ''})`, status);
    setWhenText('');
    setLocation('');
    setEta('');
    setNote('');
    setBrokerUpdated(false);
  };

  const markBrokerUpdated = (id: string) => onSave({ ...log, updates: log.updates.map((u) => (u.id === id ? { ...u, brokerUpdated: true } : u)) }, 'Broker updated about a tracking update');

  const cc = now ? checkCallStatus(load, new Date(now)) : { state: 'not_needed' as const };
  const nextStatus = TRACKING_STATUSES.find((s) => !hasStatus(load, s.id));

  return (
    <SectionCard title="Tracking" subtitle="Every update is saved with its time, source and place.">
      <div className="flex flex-col gap-4 text-sm">
        {cc.state !== 'not_needed' && (
          <div
            role={cc.state === 'overdue' ? 'alert' : undefined}
            className={`flex flex-wrap items-center gap-2 rounded-lg border p-3 ${cc.state === 'overdue' ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300' : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950'}`}
          >
            <AlarmClock className="h-4 w-4" aria-hidden />
            <span className="font-semibold">
              {cc.state === 'overdue' ? `Check call overdue${cc.minutesLate ? ` by ${durationText(cc.minutesLate)}` : ' (no update yet)'}` : `Next check call in ${durationText(cc.minutesLeft)}`}
            </span>
            <label className="ml-auto flex items-center gap-1 text-xs">
              every
              <select
                value={log.checkCallHours}
                onChange={(e) => onSave({ ...log, checkCallHours: Number(e.target.value) }, `Check calls every ${e.target.value} h`)}
                className="rounded border border-slate-300 bg-white px-1 py-0.5 dark:border-slate-700 dark:bg-slate-900"
              >
                {[1, 2, 3, 4, 6, 8].map((h) => (
                  <option key={h} value={h}>
                    {h} h
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <div className="grid gap-2 sm:grid-cols-2">
          <label>
            <span className={labelClass}>When (empty = now)</span>
            <input type="datetime-local" value={whenText} onChange={(e) => setWhenText(e.target.value)} className={fieldClass} />
          </label>
          <label>
            <span className={labelClass}>Source</span>
            <select value={source} onChange={(e) => setSource(e.target.value as UpdateSource)} className={fieldClass}>
              {Object.entries(SOURCE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className={labelClass}>Location</span>
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. I-55 near Springfield, IL" className={fieldClass} />
          </label>
          <label>
            <span className={labelClass}>ETA (optional)</span>
            <input value={eta} onChange={(e) => setEta(e.target.value)} placeholder="e.g. 3:30 PM CST" className={fieldClass} />
          </label>
          <label className="sm:col-span-2">
            <span className={labelClass}>Note (optional)</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} className={fieldClass} />
          </label>
          <label className="flex items-center gap-2 sm:col-span-2">
            <input type="checkbox" checked={brokerUpdated} onChange={(e) => setBrokerUpdated(e.target.checked)} />
            Broker already updated
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {TRACKING_STATUSES.map((s) => {
            const done = hasStatus(load, s.id);
            const isNext = nextStatus?.id === s.id;
            return (
              <button
                key={s.id}
                type="button"
                disabled={busy}
                onClick={() => record(s.id)}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 font-semibold disabled:opacity-50 ${
                  isNext ? 'bg-blue-600 text-white hover:bg-blue-700' : done ? 'border border-emerald-300 text-emerald-800 dark:border-emerald-800 dark:text-emerald-300' : 'border border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                }`}
              >
                {done && <CheckCircle2 className="h-4 w-4" aria-hidden />}
                {s.label}
              </button>
            );
          })}
          <button type="button" disabled={busy} onClick={() => record('check_call')} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">
            <PhoneCall className="h-4 w-4" aria-hidden /> Check call
          </button>
        </div>
        {error && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{error}</p>}

        <StopTimesTable load={load} log={log} now={now} onSave={onSave} />

        {(hasStatus(load, 'at_pickup') || hasStatus(load, 'loaded') || log.bol) && <BolCheckForm key={log.bol?.checkedAt ?? 'new'} load={load} log={log} yourName={yourName} busy={busy} onSave={onSave} />}

        {log.updates.length > 0 && (
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Updates ({log.updates.length})</h3>
            <ol className="flex flex-col gap-2">
              {[...log.updates].reverse().map((u) => (
                <li key={u.id} className="rounded-lg border border-slate-200 p-2 dark:border-slate-800">
                  <p className="font-semibold">
                    {STATUS_LABELS[u.status]} · {when(u.at)}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {SOURCE_LABELS[u.source]}
                    {u.location && ` · ${u.location}`}
                    {u.eta && ` · ETA ${u.eta}`} · by {u.by}
                  </p>
                  {u.note && <p className="text-xs">{u.note}</p>}
                  {u.brokerUpdated ? (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400">Broker updated</p>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => markBrokerUpdated(u.id)} className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-300">
                      Mark broker updated
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </SectionCard>
  );
}

function StopTimesTable({ load, log, now, onSave }: { load: LoadRecord; log: TrackingLog; now: number; onSave: (t: TrackingLog, reason: string) => void }) {
  const free = num(load.call.accessorials.detention.freeTimeHours ?? '');
  const setTime = (i: number, key: 'arrivedAt' | 'departedAt', value: string) => {
    const cur = log.stopTimes[String(i)] ?? { arrivedAt: null, departedAt: null };
    const next = fromLocalInput(value);
    if (next === cur[key]) return;
    onSave({ ...log, stopTimes: { ...log.stopTimes, [String(i)]: { ...cur, [key]: next } } }, `Stop ${i + 1} ${key === 'arrivedAt' ? 'arrival' : 'departure'} time ${next ? 'set' : 'cleared'}`);
  };
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Arrival / departure (your computer’s time)</h3>
      <div className="flex flex-col gap-2">
        {load.call.stops.map((s, i) => {
          const t = log.stopTimes[String(i)];
          const wait = now ? stopWait(t, free, new Date(now)) : null;
          return (
            <div key={s.id} className="rounded-lg border border-slate-200 p-2 dark:border-slate-800">
              <p className="font-semibold">
                {i + 1}. {s.type === 'pickup' ? 'Pickup' : 'Delivery'} · {[s.city, s.state].filter((x) => x.trim()).join(', ') || 'Unknown'}
              </p>
              <div className="mt-1 grid gap-2 sm:grid-cols-2">
                <label className="text-xs">
                  In
                  <input type="datetime-local" defaultValue={toLocalInput(t?.arrivedAt ?? null)} onBlur={(e) => setTime(i, 'arrivedAt', e.target.value)} className={fieldClass} />
                </label>
                <label className="text-xs">
                  Out
                  <input type="datetime-local" defaultValue={toLocalInput(t?.departedAt ?? null)} onBlur={(e) => setTime(i, 'departedAt', e.target.value)} className={fieldClass} />
                </label>
              </div>
              {wait && (
                <p className={`mt-1 text-xs ${wait.overFreeMinutes ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-slate-600 dark:text-slate-300'}`}>
                  {wait.stillThere ? 'At the stop for ' : 'Was at the stop for '}
                  {durationText(wait.minutes)}
                  {wait.overFreeMinutes === null
                    ? ' · free time unknown'
                    : wait.overFreeMinutes > 0
                      ? ` · ${durationText(wait.overFreeMinutes)} past the ${free} h free time: possible detention. Tell the broker now and get approval in writing (open a Detention problem).`
                      : ` · within the ${free} h free time`}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function BolCheckForm({ load, log, yourName, busy, onSave }: { load: LoadRecord; log: TrackingLog; yourName: string; busy: boolean; onSave: (t: TrackingLog, reason: string) => void }) {
  const b = log.bol;
  const [f, setF] = useState({
    bolNumber: b?.bolNumber ?? '',
    bolPieces: b?.bolPieces?.toString() ?? '',
    bolPallets: b?.bolPallets?.toString() ?? '',
    bolWeightLbs: b?.bolWeightLbs?.toString() ?? '',
    loadedPieces: b?.loadedPieces?.toString() ?? '',
    loadedPallets: b?.loadedPallets?.toString() ?? '',
    sealNumber: b?.sealNumber ?? '',
    noSeal: b?.noSeal ?? false,
    photoReceived: b?.photoReceived ?? false,
  });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));

  const draft: BolCheck = {
    bolNumber: f.bolNumber.trim(),
    bolPieces: num(f.bolPieces),
    bolPallets: num(f.bolPallets),
    bolWeightLbs: num(f.bolWeightLbs),
    loadedPieces: num(f.loadedPieces),
    loadedPallets: num(f.loadedPallets),
    sealNumber: f.sealNumber.trim(),
    noSeal: f.noSeal,
    photoReceived: f.photoReceived,
    checkedBy: yourName.trim(),
    checkedAt: new Date(0).toISOString(),
  };
  const problems = bolProblems(draft, load.call);

  const save = () => {
    if (!yourName.trim()) return setError('Enter your name at the top of the page first.');
    setError(null);
    onSave({ ...log, bol: { ...draft, checkedAt: new Date().toISOString() } }, problems.length ? `BOL check saved: DIFFERENCES (${problems.join('; ')})` : 'BOL check saved: matches');
  };

  const input = (k: keyof typeof f, label: string, placeholder = '') => (
    <label>
      <span className={labelClass}>{label}</span>
      <input value={f[k] as string} onChange={(e) => set(k, e.target.value)} placeholder={placeholder} inputMode={k === 'bolNumber' || k === 'sealNumber' ? 'text' : 'numeric'} className={fieldClass} />
    </label>
  );

  return (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
      <h3 className="mb-1 font-semibold">BOL check (at loading)</h3>
      <p className="mb-2 text-xs text-slate-600 dark:text-slate-300">
        Load says: {load.call.freight.pieces ?? 'Unknown'} pieces · {load.call.freight.pallets ?? 'Unknown'} pallets · {load.call.freight.totalWeightLbs?.toLocaleString('en-US') ?? 'Unknown'} lbs
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        {input('bolNumber', 'BOL #')}
        {input('bolPieces', 'BOL pieces')}
        {input('bolPallets', 'BOL pallets')}
        {input('bolWeightLbs', 'BOL weight (lbs)')}
        {input('loadedPieces', 'Driver counted pieces')}
        {input('loadedPallets', 'Driver counted pallets')}
        {input('sealNumber', 'Seal #')}
      </div>
      <div className="mt-2 flex flex-wrap gap-4">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={f.noSeal} onChange={(e) => set('noSeal', e.target.checked)} /> No seal used
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={f.photoReceived} onChange={(e) => set('photoReceived', e.target.checked)} /> BOL photo received
        </label>
      </div>
      {problems.length > 0 && (
        <div role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <p className="font-semibold">The BOL does not match. Do not continue on a guess:</p>
          <ul className="list-disc pl-4">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <p>Tell the driver not to leave until it is sorted, and open a “Weight / count differs” problem.</p>
        </div>
      )}
      <button type="button" disabled={busy} onClick={save} className="mt-2 rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
        Save BOL check
      </button>
      {b && bolMissing(b).length > 0 && <p className="mt-2 font-medium text-amber-900 dark:text-amber-300">Still missing: {bolMissing(b).join(', ')}.</p>}
      {b && <p className="mt-1 text-xs text-slate-500">Last saved {when(b.checkedAt)} by {b.checkedBy}</p>}
      {error && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
