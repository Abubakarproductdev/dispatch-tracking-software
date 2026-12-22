'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Info } from 'lucide-react';

export function FieldLabel({
  label,
  required,
  hint,
  htmlFor,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  htmlFor?: string;
}) {
  return (
    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
      <label
        htmlFor={htmlFor}
        className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-300"
      >
        {label}
        {required && <span className="ml-1 text-red-600 dark:text-red-400">*</span>}
      </label>
      {hint && (
        <span
          title={hint}
          className="inline-flex items-center gap-1 text-[11px] font-normal text-slate-500 dark:text-slate-400"
        >
          <Info className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span className="leading-tight">{hint}</span>
        </span>
      )}
    </div>
  );
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  name,
}: {
  value: T;
  onChange: (val: T) => void;
  options: Array<{ value: T; label: string }>;
  name?: string;
}) {
  return (
    <div
      role="group"
      aria-label={name}
      className="inline-flex flex-wrap rounded-lg border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800/80"
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            aria-pressed={active}
            className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              active
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-700 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function TriStateToggle({
  value,
  onChange,
  label,
  hint,
}: {
  value: 'yes' | 'no' | 'unknown';
  onChange: (val: 'yes' | 'no' | 'unknown') => void;
  label: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900/50">
      <div className="min-w-0">
        <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
          {label}
        </div>
        {hint && (
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {hint}
          </div>
        )}
      </div>
      <div className="shrink-0">
        <SegmentedControl
          value={value}
          onChange={onChange}
          name={label}
          options={[
            { value: 'yes', label: 'Yes' },
            { value: 'no', label: 'No' },
            { value: 'unknown', label: 'Unknown' },
          ]}
        />
      </div>
    </div>
  );
}

/** A small "i" that opens an explanation. Keeps the screen quiet until someone asks. */
export function InfoButton({ open, onToggle, about }: { open: boolean; onToggle: () => void; about: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={`About ${about}`}
      title="What is this?"
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:bg-slate-800 ${open ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`}
    >
      <Info className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

export function SectionCard({
  title,
  subtitle,
  note,
  rightSlot,
  children,
}: {
  title: string;
  /** Explanation, shown after pressing the "i". */
  subtitle?: string;
  /** Always visible. Only for safety, legal limits, or live facts. */
  note?: string;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [showInfo, setShowInfo] = useState(false);
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
        <div>
          <div className="flex min-h-8 items-center gap-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {title}
            </h2>
            {subtitle && <InfoButton open={showInfo} onToggle={() => setShowInfo((v) => !v)} about={title} />}
          </div>
          {note && <p className="text-sm text-slate-600 dark:text-slate-400">{note}</p>}
          {subtitle && showInfo && (
            <p className="mt-1 max-w-prose text-sm text-slate-600 dark:text-slate-400">
              {subtitle}
            </p>
          )}
        </div>
        {rightSlot}
      </div>
      {children}
    </section>
  );
}

export function MoreDetailsAccordion({
  title = 'More details',
  defaultOpen = false,
  children,
}: {
  title?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="mt-3 rounded-lg border border-slate-200 dark:border-slate-800">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
      >
        <span className="flex items-center gap-1.5">
          {open ? (
            <ChevronDown className="h-4 w-4 text-slate-500" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-500" />
          )}
          {title}
        </span>
        <span className="text-[11px] font-normal text-slate-400">
          {open ? 'Hide' : 'Show'}
        </span>
      </button>
      {open && (
        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          {children}
        </div>
      )}
    </div>
  );
}

export const inputClassName =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500';

export function parseNumericInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isNaN(parsed) ? null : parsed;
}

export function preventEnterSubmit(e: React.KeyboardEvent<HTMLElement>) {
  if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'TEXTAREA') {
    e.preventDefault();
  }
}
