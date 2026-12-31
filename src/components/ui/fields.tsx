'use client';

import type { ReactNode } from 'react';
import { parseNumericInput } from '@/components/ui/Controls';

/** Small shared pieces for the cards of a step. */
export const cardClass = 'rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900';
export const fieldClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950';
export const buttonClass = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50';
export const outlineClass = `${buttonClass} border border-slate-300 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800`;
export const primaryClass = `${buttonClass} bg-blue-600 text-white hover:bg-blue-700`;

export const usd = (n: number | null, digits = 0) => (n === null ? '?' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: digits, minimumFractionDigits: digits }));
export const numberText = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));
export const toNumber = (text: string) => {
  const n = parseNumericInput(text.replace(/[$,\s]/g, ''));
  return n !== null && n >= 0 ? n : null;
};

export function Field({ label, value, onChange, unit, placeholder, numeric = false, className = '' }: { label: string; value: string; onChange: (v: string) => void; unit?: string; placeholder?: string; numeric?: boolean; className?: string }) {
  return (
    <label className={`block text-sm font-medium ${className}`}>
      <span className="mb-1 block">{label}{unit && <span className="font-normal text-slate-500 dark:text-slate-400"> ({unit})</span>}</span>
      <input value={value} inputMode={numeric ? 'decimal' : undefined} placeholder={placeholder} autoComplete="off" onChange={(e) => onChange(e.target.value)} className={fieldClass} />
    </label>
  );
}

/** One question, a few buttons as the answer. */
export function Choice<T extends string>({ label, value, options, onChange, disabled = false }: { label: string; value: T | null; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1 text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.value} type="button" disabled={disabled} aria-pressed={value === o.value} onClick={() => onChange(o.value)} className={value === o.value ? primaryClass : outlineClass}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}

export function Tile({ label, value, tone = 'plain' }: { label: string; value: ReactNode; tone?: 'plain' | 'good' | 'bad' }) {
  return (
    <div className={`rounded-lg p-3 ${tone === 'good' ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200' : tone === 'bad' ? 'bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200' : 'bg-slate-50 dark:bg-slate-800/60'}`}>
      <p className="text-sm">{label}</p>
      <p className="text-xl font-bold tabular-nums">{value}</p>
    </div>
  );
}
