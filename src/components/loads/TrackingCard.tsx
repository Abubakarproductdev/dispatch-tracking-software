'use client';

import { useState } from 'react';
import { bolMissing, bolProblems, durationText, stopWait } from '@/lib/tracking';
import type { BolCheck, LoadRecord, TrackingLog } from '@/types/loadRecord';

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

export function StopTimesTable({ load, log, now, onSave }: { load: LoadRecord; log: TrackingLog; now: number; onSave: (t: TrackingLog, reason: string) => void }) {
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
