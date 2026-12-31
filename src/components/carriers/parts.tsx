'use client';

/** Form pieces for Carrier Assignment. Every field may stay empty. */
import { useState, type ReactNode } from 'react';
import { Plus, X } from 'lucide-react';
import { cardClass, fieldClass, outlineClass } from '@/components/ui/fields';

export function Group({ title, children, columns = true }: { title: string; children: ReactNode; columns?: boolean }) {
  return (
    <section className={cardClass}>
      <h3 className="mb-3 font-bold">{title}</h3>
      <div className={columns ? 'grid gap-4 sm:grid-cols-2' : 'flex flex-col gap-4'}>{children}</div>
    </section>
  );
}

const Label = ({ label, unit }: { label: string; unit?: string }) => (
  <span className="mb-1 block">{label}{unit && <span className="font-normal text-slate-500 dark:text-slate-400"> ({unit})</span>}</span>
);

/** A number, or empty for unknown. What is typed stays on screen; only a real number is saved. */
export function NumberInput({ label, unit, value, onChange, placeholder = 'Unknown', below0 = false }: { label: string; unit?: string; value: number | null; onChange: (n: number | null) => void; placeholder?: string; below0?: boolean }) {
  const [typed, setTyped] = useState<string | null>(null);
  const read = (raw: string) => {
    const clean = raw.replace(/[$,\s]/g, '');
    const n = Number(clean);
    return clean !== '' && Number.isFinite(n) && (below0 || n >= 0) ? n : null;
  };
  const wrong = typed !== null && typed.trim() !== '' && read(typed) === null;
  return (
    <label className="block text-sm font-medium">
      <Label label={label} unit={unit} />
      <input
        value={typed ?? value ?? ''}
        inputMode={below0 ? 'text' : 'decimal'}
        placeholder={placeholder}
        autoComplete="off"
        aria-invalid={wrong}
        onChange={(e) => {
          setTyped(e.target.value);
          onChange(read(e.target.value));
        }}
        onBlur={() => !wrong && setTyped(null)}
        className={fieldClass}
      />
      {wrong && <span role="alert" className="mt-1 block font-normal text-red-700 dark:text-red-400">Type a number, for example 53.</span>}
    </label>
  );
}

export function DateInput({ label, value, onChange, type = 'date' }: { label: string; value: string | null; onChange: (v: string | null) => void; type?: 'date' | 'datetime-local' }) {
  return (
    <label className="block text-sm font-medium">
      <Label label={label} />
      <input type={type} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} className={fieldClass} />
    </label>
  );
}

export function NotesInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block text-sm font-medium sm:col-span-2">
      <Label label={label} />
      <textarea rows={3} value={value} onChange={(e) => onChange(e.target.value)} className={fieldClass} />
    </label>
  );
}

const Chip = ({ text, onRemove }: { text: string; onRemove: () => void }) => (
  <li className="inline-flex items-center gap-1 rounded-full bg-slate-100 pl-3 text-sm font-medium dark:bg-slate-800">
    {text}
    <button type="button" onClick={onRemove} aria-label={`Remove ${text}`} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-slate-200 dark:hover:bg-slate-700"><X className="h-4 w-4" aria-hidden /></button>
  </li>
);

/** Several places, one at a time. Leaving the box also adds what was typed. */
export function PlacesInput({ label, value, onChange, placeholder }: { label: string; value: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [typed, setTyped] = useState('');
  const add = () => {
    const place = typed.trim();
    if (place && !value.some((v) => v.toLowerCase() === place.toLowerCase())) onChange([...value, place]);
    setTyped('');
  };
  return (
    <div className="text-sm font-medium">
      <label>
        <Label label={label} />
        <span className="flex gap-2">
          <input value={typed} placeholder={placeholder} autoComplete="off" onChange={(e) => setTyped(e.target.value)} onBlur={add} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} className={fieldClass} />
          <button type="button" onClick={add} aria-label={`Add to ${label}`} className={`${outlineClass} px-3`}><Plus className="h-4 w-4" aria-hidden /></button>
        </span>
      </label>
      {value.length > 0 && <ul className="mt-2 flex flex-wrap gap-2">{value.map((v) => <Chip key={v} text={v} onRemove={() => onChange(value.filter((x) => x !== v))} />)}</ul>}
    </div>
  );
}

export function LanesInput({ value, onChange }: { value: { from: string; to: string }[]; onChange: (v: { from: string; to: string }[]) => void }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const add = () => {
    if (!from.trim() && !to.trim()) return;
    onChange([...value, { from: from.trim() || 'Anywhere', to: to.trim() || 'Anywhere' }]);
    setFrom('');
    setTo('');
  };
  const box = (name: string, v: string, set: (s: string) => void, placeholder: string) => (
    <input value={v} aria-label={`Favorite lane ${name}`} placeholder={placeholder} autoComplete="off" onChange={(e) => set(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} className={`${fieldClass} min-w-0 flex-1`} />
  );
  return (
    <div role="group" aria-label="Favorite lanes" className="text-sm font-medium">
      <Label label="Favorite lanes" />
      {/* Leaving both boxes adds the lane, so nothing typed gets lost. */}
      <div className="flex items-center gap-2" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && add()}>
        {box('from', from, setFrom, 'From: Dallas, TX')}
        {box('to', to, setTo, 'To: Atlanta, GA')}
        <button type="button" onClick={add} aria-label="Add lane" className={`${outlineClass} px-3`}><Plus className="h-4 w-4" aria-hidden /></button>
      </div>
      {value.length > 0 && <ul className="mt-2 flex flex-wrap gap-2">{value.map((l, i) => <Chip key={`${l.from}-${l.to}-${i}`} text={`${l.from} → ${l.to}`} onRemove={() => onChange(value.filter((_, x) => x !== i))} />)}</ul>}
    </div>
  );
}
