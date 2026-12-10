'use client';

import { useEffect, useMemo, useState } from 'react';
import { Building2, Plus, Search } from 'lucide-react';
import { inputClassName } from '@/components/ui/Controls';
import { fetchActivity, fetchRecords, removeRecord, saveChanges, saveNewRecord } from '@/lib/api';
import {
  emptyCarrierFields,
  getCarrierReadiness,
  readinessSummary,
  withCarrierDefaults,
} from '@/lib/carrierReadiness';
import type { ActivityEntry } from '@/lib/db';
import type { Carrier, CarrierFields } from '@/types/carrier';
import { CarrierForm } from './CarrierForm';
import { ReadinessBadge } from './ReadinessBadge';

type Selection = { mode: 'none' } | { mode: 'new' } | { mode: 'edit'; id: string };

function toFields(carrier: Carrier): CarrierFields {
  return withCarrierDefaults(carrier);
}

export function CarriersPage() {
  const [carriers, setCarriers] = useState<Carrier[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selection, setSelection] = useState<Selection>({ mode: 'none' });
  const [form, setForm] = useState<CarrierFields>(emptyCarrierFields);
  const [savedForm, setSavedForm] = useState<CarrierFields>(emptyCarrierFields);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showNameError, setShowNameError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);

  useEffect(() => {
    fetchRecords<Carrier>('carriers')
      .then((list) => setCarriers(list))
      .catch((e: Error) => setLoadError(e.message));
  }, []);

  const selectedId = selection.mode === 'edit' ? selection.id : null;

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    fetchActivity({ collection: 'carriers', recordId: selectedId, limit: 10 })
      .then((entries) => {
        if (!cancelled) setActivity(entries);
      })
      .catch(() => {
        if (!cancelled) setActivity([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, savedForm]);

  const readiness = useMemo(() => getCarrierReadiness(form), [form]);
  const isDirty = JSON.stringify(form) !== JSON.stringify(savedForm);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = [...(carriers ?? [])].sort((a, b) => a.companyName.localeCompare(b.companyName));
    if (!q) return list;
    return list.filter((c) =>
      [c.companyName, c.dbaName, c.mcNumber, c.dotNumber, c.ownerName, c.phone]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [carriers, search]);

  function confirmLeave(): boolean {
    return !isDirty || window.confirm('You have unsaved changes. Leave without saving them?');
  }

  function openCarrier(carrier: Carrier) {
    if (selectedId === carrier.id || !confirmLeave()) return;
    const fields = toFields(carrier);
    setSelection({ mode: 'edit', id: carrier.id });
    setForm(fields);
    setSavedForm(fields);
    resetFormMessages();
  }

  function startNew() {
    if (!confirmLeave()) return;
    const fields = emptyCarrierFields();
    setSelection({ mode: 'new' });
    setForm(fields);
    setSavedForm(fields);
    setActivity([]);
    resetFormMessages();
  }

  function resetFormMessages() {
    setReason('');
    setSaveError(null);
    setShowNameError(false);
    setNotice(null);
  }

  async function handleSave() {
    if (!form.companyName.trim()) {
      setShowNameError(true);
      setSaveError('Enter the company name, then save again.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const fields = form as unknown as Record<string, unknown>;
      if (selection.mode === 'new') {
        const created = await saveNewRecord<Carrier>('carriers', fields, 'New carrier added');
        setCarriers((prev) => [...(prev ?? []), created]);
        setSelection({ mode: 'edit', id: created.id });
        setSavedForm(toFields(created));
        setForm(toFields(created));
        setNotice(`Saved "${created.companyName}".`);
      } else if (selection.mode === 'edit') {
        const updated = await saveChanges<Carrier>('carriers', selection.id, fields, reason);
        setCarriers((prev) => (prev ?? []).map((c) => (c.id === updated.id ? updated : c)));
        setSavedForm(toFields(updated));
        setForm(toFields(updated));
        setReason('');
        setNotice('Changes saved.');
      }
    } catch (e) {
      setSaveError(`Could not save: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (selection.mode !== 'edit') return;
    const name = savedForm.companyName || 'this carrier';
    const why = window.prompt(
      `Delete carrier "${name}"?\n\nIt disappears from the list, but a copy stays in the activity log.\nType a reason to confirm (e.g. "Added twice"):`
    );
    if (why === null) return;
    if (!why.trim()) {
      setSaveError('Write a reason to delete the carrier.');
      return;
    }
    try {
      await removeRecord('carriers', selection.id, why);
      setCarriers((prev) => (prev ?? []).filter((c) => c.id !== selection.id));
      setSelection({ mode: 'none' });
      setForm(emptyCarrierFields());
      setSavedForm(emptyCarrierFields());
      setNotice(null);
    } catch (e) {
      setSaveError(`Could not delete: ${(e as Error).message}`);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Carriers</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Carrier companies, their authority and documents, and whether they are ready for loads.
          </p>
        </div>
        <button
          type="button"
          onClick={startNew}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add carrier
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
        {/* ---------- List ---------- */}
        <section aria-label="Carrier list" className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-4">
          <div className="border-b border-slate-100 p-3 dark:border-slate-800">
            <label htmlFor="carrier-search" className="sr-only">
              Search carriers
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                id="carrier-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name, MC, DOT, phone"
                className={`${inputClassName} pl-9`}
              />
            </div>
          </div>

          {loadError ? (
            <p className="p-4 text-sm text-red-700 dark:text-red-400">
              Could not load carriers: {loadError} Refresh the page to try again.
            </p>
          ) : carriers === null ? (
            <div className="space-y-2 p-3" aria-label="Loading carriers">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
              ))}
            </div>
          ) : carriers.length === 0 ? (
            <div className="p-6 text-center">
              <Building2 className="mx-auto h-8 w-8 text-slate-300" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium">No carriers yet</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Add the first carrier you dispatch for.</p>
              <button
                type="button"
                onClick={startNew}
                className="mt-3 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300"
              >
                Add carrier
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">
              No carrier matches “{search}”.{' '}
              <button type="button" onClick={() => setSearch('')} className="font-semibold text-blue-700 hover:underline dark:text-blue-300">
                Clear search
              </button>
            </p>
          ) : (
            <ul className="max-h-[70vh] overflow-y-auto p-2">
              {filtered.map((carrier) => {
                const r = getCarrierReadiness(withCarrierDefaults(carrier));
                const active = carrier.id === selectedId;
                return (
                  <li key={carrier.id}>
                    <button
                      type="button"
                      onClick={() => openCarrier(carrier)}
                      aria-current={active ? 'true' : undefined}
                      className={`w-full rounded-lg px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-blue-500 ${
                        active ? 'bg-blue-50 ring-1 ring-blue-200 dark:bg-blue-950/40 dark:ring-blue-900' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium">{carrier.companyName}</span>
                        <ReadinessBadge status={r.status} />
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        MC {carrier.mcNumber || '—'} · DOT {carrier.dotNumber || '—'}
                      </div>
                      {r.status !== 'Ready' && (
                        <div className="mt-1 truncate text-xs text-slate-600 dark:text-slate-300">{readinessSummary(r)}</div>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* ---------- Form ---------- */}
        {selection.mode === 'none' ? (
          <section className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">
            Pick a carrier from the list, or press <strong>Add carrier</strong>.
          </section>
        ) : (
          <section aria-label={selection.mode === 'new' ? 'New carrier' : 'Edit carrier'}>
            <h2 className="mb-3 text-lg font-semibold">
              {selection.mode === 'new' ? 'New carrier' : savedForm.companyName}
            </h2>
            <CarrierForm value={form} onChange={setForm} readiness={readiness} showNameError={showNameError} />

            {selection.mode === 'edit' && activity.length > 0 && (
              <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="text-sm font-semibold">Recent changes</h3>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  {activity.map((entry) => (
                    <li key={entry.id}>
                      <span className="font-medium">{new Date(entry.at).toLocaleString()}</span> · {entry.action}
                      {entry.action === 'updated' && `: ${entry.changes.map((c) => c.field).join(', ')}`}
                      {entry.reason && <span className="text-slate-500"> (why: {entry.reason})</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Save bar */}
            <div className="sticky bottom-0 mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white/95 p-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
              {selection.mode === 'edit' && isDirty && (
                <div>
                  <label htmlFor="carrier-change-reason" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Reason for this change (optional, saved in the log)
                  </label>
                  <input
                    id="carrier-change-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. New COI received from carrier"
                    className={inputClassName}
                  />
                </div>
              )}
              {saveError && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{saveError}</p>}
              {notice && !isDirty && <p role="status" className="text-sm font-medium text-emerald-700 dark:text-emerald-400">{notice}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving || (selection.mode === 'edit' && !isDirty)}
                  className="inline-flex min-h-[40px] items-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
                >
                  {saving ? 'Saving…' : selection.mode === 'new' ? 'Save carrier' : 'Save changes'}
                </button>
                {isDirty && (
                  <button
                    type="button"
                    onClick={() => {
                      setForm(savedForm);
                      setSaveError(null);
                      setShowNameError(false);
                    }}
                    className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-300 px-4 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    Undo changes
                  </button>
                )}
                {selection.mode === 'edit' && (
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="ml-auto inline-flex min-h-[40px] items-center rounded-lg px-3 text-sm font-medium text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    Delete carrier
                  </button>
                )}
              </div>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
