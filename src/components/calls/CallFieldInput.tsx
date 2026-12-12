'use client';

import { FieldLabel, inputClassName, preventEnterSubmit } from '@/components/ui/Controls';
import type { CallField } from '@/lib/calls/engine';
import { fieldOptions } from '@/lib/calls/options';
import type { CallData, CallValue } from '@/types/call';

/** UTC ISO → what a datetime-local box shows (this computer's time). */
export function toLocalInput(iso: string): string {
  const t = Date.parse(iso);
  if (!iso || Number.isNaN(t)) return '';
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export const fromLocalInput = (value: string): string => (value && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : '');

export const chipClass = (on: boolean) =>
  `min-h-[40px] rounded-lg border px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${
    on
      ? 'border-blue-600 bg-blue-600 text-white'
      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
  }`;

/** One detail to fill in during the call. */
export function CallFieldInput({ field, data, onChange }: { field: CallField; data: CallData; onChange: (value: CallValue) => void }) {
  const id = `call-${field.key}`;
  const raw = data[field.key];
  const text = typeof raw === 'string' ? raw : '';
  const many = Array.isArray(raw) ? raw : [];
  const label = field.unit ? `${field.label} (${field.unit})` : field.label;

  if (field.type === 'choice' || field.type === 'multi') {
    return (
      <div className="sm:col-span-2" role="group" aria-label={field.label}>
        <FieldLabel label={label} hint={field.hint} />
        <div className="flex flex-wrap gap-2">
          {fieldOptions(field, data).map((o) => {
            const on = field.type === 'multi' ? many.includes(o.value) : text === o.value;
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={on}
                className={chipClass(on)}
                onClick={() => onChange(field.type === 'multi' ? (on ? many.filter((v) => v !== o.value) : [...many, o.value]) : on ? '' : o.value)}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  if (field.type === 'textarea') {
    return (
      <div className="sm:col-span-2">
        <FieldLabel label={label} htmlFor={id} hint={field.hint} />
        <textarea id={id} rows={3} value={text} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} className={inputClassName} />
      </div>
    );
  }
  const datetime = field.type === 'datetime';
  return (
    <div>
      <FieldLabel label={label} htmlFor={id} hint={field.hint ?? (datetime ? 'your local time' : undefined)} />
      <input
        id={id}
        type={datetime ? 'datetime-local' : field.type}
        step={field.type === 'number' ? 'any' : undefined}
        inputMode={field.type === 'number' ? 'decimal' : undefined}
        value={datetime ? toLocalInput(text) : text}
        placeholder={field.placeholder}
        onChange={(e) => onChange(datetime ? fromLocalInput(e.target.value) : e.target.value)}
        onKeyDown={preventEnterSubmit}
        className={inputClassName}
      />
    </div>
  );
}
