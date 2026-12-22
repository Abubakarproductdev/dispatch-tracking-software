'use client';

/** Shared pieces for "list + form" pages: the list panel, save bar, change history and form fields. */
import { useState, type ReactNode } from 'react';
import { OwnerFiles } from '@/components/documents/OwnerFiles';
import type { DocOwnerType } from '@/types/document';
import { CircleCheck, Plus, Search, TriangleAlert, type LucideIcon } from 'lucide-react';
import { FieldLabel, InfoButton, inputClassName, parseNumericInput, preventEnterSubmit } from '@/components/ui/Controls';
import type { ActivityEntry, DbRecord } from '@/lib/db';
import type { RecordEditor } from './useRecordEditor';

// ---------------------------------------------------------------------------
// Page header
// ---------------------------------------------------------------------------

export function PageHeader({ title, description, note, action }: { title: string; description?: string; /** Always visible. */ note?: string; action?: ReactNode }) {
  const [showInfo, setShowInfo] = useState(false);
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="flex items-center gap-1">
          <h1 className="text-2xl font-semibold">{title}</h1>
          {description && <InfoButton open={showInfo} onToggle={() => setShowInfo((v) => !v)} about={title} />}
        </div>
        {note && <p className="text-sm text-slate-600 dark:text-slate-400">{note}</p>}
        {description && showInfo && <p className="mt-1 max-w-prose text-sm text-slate-600 dark:text-slate-400">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function PrimaryButton({ children, onClick, icon: Icon = Plus }: { children: ReactNode; onClick: () => void; icon?: LucideIcon }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// List panel
// ---------------------------------------------------------------------------

export interface ListItem {
  id: string;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  detail?: string;
}

export function RecordListPanel({
  label,
  items,
  totalCount,
  loading,
  loadError,
  selectedId,
  onSelect,
  search,
  onSearch,
  searchPlaceholder,
  emptyIcon: EmptyIcon,
  emptyTitle,
  emptyText,
  addLabel,
  onAdd,
}: {
  label: string;
  items: ListItem[];
  totalCount: number;
  loading: boolean;
  loadError: string | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  search: string;
  onSearch: (value: string) => void;
  searchPlaceholder: string;
  emptyIcon: LucideIcon;
  emptyTitle: string;
  emptyText: string;
  addLabel: string;
  onAdd: () => void;
}) {
  const searchId = `search-${label.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <section aria-label={label} className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-4">
      <div className="border-b border-slate-100 p-3 dark:border-slate-800">
        <label htmlFor={searchId} className="sr-only">
          Search {label.toLowerCase()}
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            id={searchId}
            type="search"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={searchPlaceholder}
            className={`${inputClassName} pl-9`}
          />
        </div>
      </div>

      {loadError ? (
        <p className="p-4 text-sm text-red-700 dark:text-red-400">
          Could not load the list: {loadError} Refresh the page to try again.
        </p>
      ) : loading ? (
        <div className="space-y-2 p-3" aria-label="Loading">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      ) : totalCount === 0 ? (
        <div className="p-6 text-center">
          <EmptyIcon className="mx-auto h-8 w-8 text-slate-300" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium">{emptyTitle}</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{emptyText}</p>
          <button type="button" onClick={onAdd} className="mt-3 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300">
            {addLabel}
          </button>
        </div>
      ) : items.length === 0 ? (
        <p className="p-4 text-sm text-slate-500">
          Nothing matches “{search}”.{' '}
          <button type="button" onClick={() => onSearch('')} className="font-semibold text-blue-700 hover:underline dark:text-blue-300">
            Clear search
          </button>
        </p>
      ) : (
        <ul className="max-h-[70vh] overflow-y-auto p-2">
          {items.map((item) => {
            const active = item.id === selectedId;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onSelect(item.id)}
                  aria-current={active ? 'true' : undefined}
                  className={`w-full rounded-lg px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-blue-500 ${
                    active ? 'bg-blue-50 ring-1 ring-blue-200 dark:bg-blue-950/40 dark:ring-blue-900' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium">{item.title}</span>
                    {item.badge}
                  </div>
                  {item.subtitle && <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{item.subtitle}</div>}
                  {item.detail && <div className="mt-1 truncate text-xs text-slate-600 dark:text-slate-300">{item.detail}</div>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Simple text search across a few fields of each record. */
export function matchesSearch(search: string, values: unknown[]): boolean {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  return values.some((v) => v !== null && v !== undefined && String(v).toLowerCase().includes(q));
}

// ---------------------------------------------------------------------------
// Editor frame: placeholder, heading, form, change history and save bar
// ---------------------------------------------------------------------------

export function EditorFrame<F extends object, R extends DbRecord>({
  editor,
  noun,
  title,
  emptyHint,
  children,
  files,
}: {
  editor: RecordEditor<F, R>;
  noun: string;
  title: string;
  emptyHint: ReactNode;
  children: ReactNode;
  /** Show the uploaded-files box for this kind of record (only for saved records). */
  files?: DocOwnerType;
}) {
  if (editor.selection.mode === 'none') {
    return (
      <section className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">
        {emptyHint}
      </section>
    );
  }
  const isNew = editor.selection.mode === 'new';
  return (
    <section aria-label={isNew ? `New ${noun}` : `Edit ${noun}`}>
      <h2 className="mb-3 text-lg font-semibold">{isNew ? `New ${noun}` : title}</h2>
      {children}
      {!isNew && files && editor.selection.mode === 'edit' && <OwnerFiles ownerType={files} ownerId={editor.selection.id} />}
      {!isNew && <RecentChanges entries={editor.activity} />}
      <SaveBar editor={editor} noun={noun} />
    </section>
  );
}

export function RecentChanges({ entries }: { entries: ActivityEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="text-sm font-semibold">Recent changes</h3>
      <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
        {entries.map((entry) => (
          <li key={entry.id}>
            <span className="font-medium">{new Date(entry.at).toLocaleString()}</span> · {entry.action}
            {entry.action === 'updated' && `: ${entry.changes.map((c) => c.field).join(', ')}`}
            {entry.reason && <span className="text-slate-500"> (why: {entry.reason})</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function SaveBar<F extends object, R extends DbRecord>({ editor, noun }: { editor: RecordEditor<F, R>; noun: string }) {
  const isNew = editor.selection.mode === 'new';
  return (
    <div className="sticky bottom-0 mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white/95 p-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
      {!isNew && editor.isDirty && (
        <div>
          <label htmlFor={`${noun}-change-reason`} className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
            Reason for this change (optional, saved in the log)
          </label>
          <input
            id={`${noun}-change-reason`}
            value={editor.reason}
            onChange={(e) => editor.setReason(e.target.value)}
            onKeyDown={preventEnterSubmit}
            className={inputClassName}
          />
        </div>
      )}
      {editor.saveError && (
        <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
          {editor.saveError}
        </p>
      )}
      {editor.notice && !editor.isDirty && (
        <p role="status" className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
          {editor.notice}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={editor.save}
          disabled={editor.saving || (!isNew && !editor.isDirty)}
          className="inline-flex min-h-[40px] items-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
        >
          {editor.saving ? 'Saving…' : isNew ? `Save ${noun}` : 'Save changes'}
        </button>
        {editor.isDirty && (
          <button
            type="button"
            onClick={editor.undo}
            className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-300 px-4 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Undo changes
          </button>
        )}
        {!isNew && (
          <button
            type="button"
            onClick={editor.remove}
            className="ml-auto inline-flex min-h-[40px] items-center rounded-lg px-3 text-sm font-medium text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            Delete {noun}
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Warnings box
// ---------------------------------------------------------------------------

export function WarningsBox({ heading, badge, warnings, okText, footnote }: { heading: string; badge?: ReactNode; warnings: string[]; okText: string; footnote?: string }) {
  return (
    <section aria-live="polite" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{heading}</span>
        {badge}
      </div>
      {warnings.length === 0 ? (
        <p className="mt-2 flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-400">
          <CircleCheck className="h-4 w-4" aria-hidden="true" />
          {okText}
        </p>
      ) : (
        <ul className="mt-2 space-y-1 text-sm text-amber-800 dark:text-amber-300">
          {warnings.map((w) => (
            <li key={w} className="flex items-start gap-1.5">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {w}
            </li>
          ))}
        </ul>
      )}
      {footnote && <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{footnote}</p>}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Form fields
// ---------------------------------------------------------------------------

export function TextField({
  id,
  label,
  value,
  onChange,
  required,
  type = 'text',
  hint,
  placeholder,
  error,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: string;
  hint?: string;
  placeholder?: string;
  error?: string | null;
}) {
  return (
    <div>
      <FieldLabel label={label} htmlFor={id} required={required} hint={hint} />
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={preventEnterSubmit}
        aria-invalid={error ? true : undefined}
        className={inputClassName}
      />
      {error && <p className="mt-1 text-xs font-medium text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}

export function NumberField({
  id,
  label,
  value,
  onChange,
  hint,
  unit,
  step,
}: {
  id: string;
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  hint?: string;
  unit?: string;
  step?: string;
}) {
  return (
    <div>
      <FieldLabel label={unit ? `${label} (${unit})` : label} htmlFor={id} hint={hint} />
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        value={value ?? ''}
        placeholder="Unknown"
        onChange={(e) => onChange(parseNumericInput(e.target.value))}
        onKeyDown={preventEnterSubmit}
        className={inputClassName}
      />
    </div>
  );
}

export function DateField({ id, label, value, onChange }: { id: string; label: string; value: string | null; onChange: (value: string | null) => void }) {
  return (
    <div>
      <FieldLabel label={label} htmlFor={id} />
      <input id={id} type="date" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} className={inputClassName} />
    </div>
  );
}

export function SelectField<T extends string>({
  id,
  label,
  value,
  onChange,
  options,
  required,
}: {
  id: string;
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string }>;
  required?: boolean;
}) {
  return (
    <div>
      <FieldLabel label={label} htmlFor={id} required={required} />
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)} className={inputClassName}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function CheckboxField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex min-h-[44px] items-center gap-3 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-blue-600" />
      {label}
    </label>
  );
}

/** Small status pill (text + colour). */
export function StatusPill({ tone, children }: { tone: 'green' | 'amber' | 'red' | 'slate'; children: ReactNode }) {
  const tones = {
    green: 'bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900',
    amber: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-900',
    red: 'bg-red-50 text-red-800 ring-red-200 dark:bg-red-950/50 dark:text-red-300 dark:ring-red-900',
    slate: 'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
  };
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${tones[tone]}`}>{children}</span>;
}
