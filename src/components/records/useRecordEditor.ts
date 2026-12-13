'use client';

/**
 * Shared logic for every "list + form" page (Carriers, Trucks, Drivers, Brokers…):
 * loading the list, picking a record, tracking unsaved changes, saving, deleting
 * and showing the recent change history.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchActivity, fetchRecords, removeRecord, saveChanges, saveNewRecord } from '@/lib/api';
import type { ActivityEntry, CollectionName, DbRecord } from '@/lib/db';

export type Selection = { mode: 'none' } | { mode: 'new' } | { mode: 'edit'; id: string };

interface Options<F, R extends DbRecord> {
  collection: CollectionName;
  /** Blank form for a new record. */
  empty: () => F;
  /** Turns a saved record into form values (fills in any missing fields). */
  toFields: (record: R) => F;
  /** Return a message if the form cannot be saved yet. */
  validate: (fields: F) => string | null;
  /** Readable name, used in messages ("Saved ABC Trucking"). */
  labelOf: (fields: F) => string;
  /** Word used in messages, e.g. "carrier". */
  noun: string;
}

export function useRecordEditor<F extends object, R extends DbRecord>(options: Options<F, R>) {
  const { collection, empty, toFields, validate, labelOf, noun } = options;

  const [records, setRecords] = useState<R[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>({ mode: 'none' });
  const [form, setForm] = useState<F>(empty);
  const [savedForm, setSavedForm] = useState<F>(empty);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showValidation, setShowValidation] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);

  const reload = useCallback(() => {
    fetchRecords<R>(collection)
      .then((list) => {
        setRecords(list);
        setLoadError(null);
      })
      .catch((e: Error) => setLoadError(e.message));
  }, [collection]);

  useEffect(() => {
    reload();
  }, [reload]);

  const selectedId = selection.mode === 'edit' ? selection.id : null;

  // Load the change history whenever a record is opened or saved.
  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    fetchActivity({ collection, recordId: selectedId, limit: 10 })
      .then((entries) => !cancelled && setActivity(entries))
      .catch(() => !cancelled && setActivity([]));
    return () => {
      cancelled = true;
    };
  }, [collection, selectedId, savedForm]);

  const isDirty = JSON.stringify(form) !== JSON.stringify(savedForm);

  function clearMessages() {
    setReason('');
    setSaveError(null);
    setShowValidation(false);
    setNotice(null);
  }

  function confirmLeave(): boolean {
    return !isDirty || window.confirm('You have unsaved changes. Leave without saving them?');
  }

  function open(record: R) {
    if (selectedId === record.id || !confirmLeave()) return;
    const fields = toFields(record);
    setSelection({ mode: 'edit', id: record.id });
    setForm(fields);
    setSavedForm(fields);
    clearMessages();
  }

  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  });

  // A link like /carriers?id=… opens that record once the list is there.
  const linkedIdUsed = useRef(false);
  useEffect(() => {
    if (!records || linkedIdUsed.current) return;
    linkedIdUsed.current = true;
    const id = new URLSearchParams(window.location.search).get('id');
    const record = id ? records.find((r) => r.id === id) : undefined;
    if (record) queueMicrotask(() => openRef.current(record));
  }, [records]);

  /** Start a blank form. `preset` pre-fills some fields (e.g. the carrier). */
  function startNew(preset?: Partial<F>) {
    if (!confirmLeave()) return;
    const fields = { ...empty(), ...preset };
    setSelection({ mode: 'new' });
    setForm(fields);
    setSavedForm(fields);
    setActivity([]);
    clearMessages();
  }

  function close() {
    if (!confirmLeave()) return;
    setSelection({ mode: 'none' });
    setForm(empty());
    setSavedForm(empty());
    clearMessages();
  }

  function undo() {
    setForm(savedForm);
    setSaveError(null);
    setShowValidation(false);
  }

  async function save() {
    const problem = validate(form);
    if (problem) {
      setShowValidation(true);
      setSaveError(problem);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const fields = form as unknown as Record<string, unknown>;
      if (selection.mode === 'new') {
        const created = await saveNewRecord<R>(collection, fields, `New ${noun} added`);
        setRecords((prev) => [...(prev ?? []), created]);
        setSelection({ mode: 'edit', id: created.id });
        setSavedForm(toFields(created));
        setForm(toFields(created));
        setNotice(`Saved "${labelOf(toFields(created))}".`);
      } else if (selection.mode === 'edit') {
        const updated = await saveChanges<R>(collection, selection.id, fields, reason);
        setRecords((prev) => (prev ?? []).map((r) => (r.id === updated.id ? updated : r)));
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

  async function remove() {
    if (selection.mode !== 'edit') return;
    const name = labelOf(savedForm) || `this ${noun}`;
    const why = window.prompt(
      `Delete ${noun} "${name}"?\n\nIt disappears from the list, but a copy stays in the activity log.\nType a reason to confirm (e.g. "Added twice"):`
    );
    if (why === null) return;
    if (!why.trim()) {
      setSaveError(`Write a reason to delete the ${noun}.`);
      return;
    }
    try {
      await removeRecord(collection, selection.id, why);
      setRecords((prev) => (prev ?? []).filter((r) => r.id !== selection.id));
      setSelection({ mode: 'none' });
      setForm(empty());
      setSavedForm(empty());
      clearMessages();
    } catch (e) {
      setSaveError(`Could not delete: ${(e as Error).message}`);
    }
  }

  return {
    records,
    loadError,
    reload,
    selection,
    selectedId,
    form,
    setForm,
    savedForm,
    isDirty,
    reason,
    setReason,
    saving,
    saveError,
    showValidation,
    notice,
    activity,
    open,
    startNew,
    close,
    undo,
    save,
    remove,
  };
}

export type RecordEditor<F extends object, R extends DbRecord> = ReturnType<typeof useRecordEditor<F, R>>;
