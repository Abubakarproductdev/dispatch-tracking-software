'use client';

import { useState, type FormEvent } from 'react';
import { ExternalLink } from 'lucide-react';
import { DateInput, NumberInput } from '@/components/carriers/parts';
import { Field, outlineClass, primaryClass } from '@/components/ui/fields';
import { useWorkspace } from '@/components/workspace/Workspace';
import { todayLocal } from '@/lib/carrierReadiness';
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import { RATE_SERVICES } from '@/lib/marketRates';
import { codeOf, readPlace } from '@/lib/places';
import type { EquipmentType } from '@/types/load';
import { linkClass, quietClass } from './parts';

/** What a market pays, typed by hand, because no live rate service is connected. */
export function RateForm({ place, equipment, onDone }: { place: string; equipment: EquipmentType; onDone?: () => void }) {
  const w = useWorkspace();
  const [where, setWhere] = useState(place);
  const [n, setN] = useState<{ outPerMile: number | null; inPerMile: number | null; loads: number | null; trucks: number | null }>({ outPerMile: null, inPerMile: null, loads: null, trucks: null });
  const [seenOn, setSeenOn] = useState<string | null>(todayLocal());
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [round, setRound] = useState(0);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const at = readPlace(where);
    if (!codeOf(at.state)) return setProblem('Type the city and the state, for example Dallas, TX.');
    if (Object.values(n).every((x) => x === null)) return setProblem('Type at least one number.');
    setBusy(true);
    setProblem('');
    try {
      await w.add('market_rates', { city: at.city, state: codeOf(at.state), equipment, ...n, seenOn: seenOn ?? todayLocal(), source: source.trim(), note: '' });
      setN({ outPerMile: null, inPerMile: null, loads: null, trucks: null });
      setRound((r) => r + 1);
      onDone?.();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'Try again.');
    }
    setBusy(false);
  };
  const number = (label: string, key: keyof typeof n, unit?: string) => <NumberInput key={`${key}${round}`} label={label} unit={unit} value={n[key]} onChange={(v) => setN((x) => ({ ...x, [key]: v }))} />;
  return (
    <form onSubmit={(e) => void save(e)} className="flex flex-col gap-3">
      <p className={quietClass}>Numbers for a {EQUIPMENT_LABELS[equipment].toLowerCase()}, from your load board.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="City and state" placeholder="Dallas, TX" value={where} onChange={setWhere} />
        <Field label="Where you saw it" placeholder="DAT, Truckstop, a broker" value={source} onChange={setSource} />
        {number('Loads going out pay', 'outPerMile', '$ a mile')}
        {number('Loads coming in pay', 'inPerMile', '$ a mile')}
        {number('Loads on the board', 'loads')}
        {number('Trucks on the board', 'trucks')}
        <DateInput label="Seen on" value={seenOn} onChange={setSeenOn} />
      </div>
      {problem && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{problem}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primaryClass}>{busy ? 'Saving…' : 'Save these numbers'}</button>
        {onDone && <button type="button" onClick={onDone} className={outlineClass}>Close</button>}
      </div>
    </form>
  );
}

export function RateServices() {
  return (
    <details className="text-sm">
      <summary className="min-h-[44px] cursor-pointer py-2.5 font-semibold">Where can I get these numbers?</summary>
      <p className="mb-2">No live rate service is connected, so nothing is filled in for you. These have the numbers:</p>
      <ul className="space-y-2">
        {RATE_SERVICES.map((s) => (
          <li key={s.name}><a href={s.href} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-1 ${linkClass}`}>{s.name} <ExternalLink className="h-3.5 w-3.5" aria-hidden /></a>, {s.price}. {s.gives}</li>
        ))}
      </ul>
      <p className="mt-2 text-slate-600 dark:text-slate-300">Prices from December 2026. To fill numbers in by itself, the app needs an API contract with DAT or Truckstop. They only give that price on request.</p>
    </details>
  );
}
