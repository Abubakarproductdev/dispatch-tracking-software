'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, Eye, ExternalLink, Trash2, Upload } from 'lucide-react';
import { SectionCard } from '@/components/ui/Controls';
import { StatusPill } from '@/components/records/RecordParts';
import { fetchRecords, saveChanges } from '@/lib/api';
import { DOC_STATUS_LABELS, DOC_TYPES_FOR, DOC_TYPE_LABELS, MAX_FILE_BYTES, sizeText } from '@/lib/documents';
import type { DocumentStatus } from '@/types/carrier';
import type { DocOwnerType, DocType, DocumentRecord } from '@/types/document';

const fieldClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950';
const labelClass = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500';
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const DOC_STATUS_TONE: Record<DocumentStatus, 'green' | 'amber' | 'red' | 'slate'> = { checked: 'green', received: 'amber', needs_replacement: 'red', missing: 'slate', requested: 'amber' };

/** Uploaded files for one carrier / driver / truck / broker / load, with upload and status. */
export function DocumentsPanel({
  ownerType,
  ownerId,
  yourName,
  title = 'Files',
  subtitle = 'Kept privately on the server (never in the browser). Uploading a file does not make anyone “legal” or “compliant”: check it, then set it to Checked.',
  presetType,
  onChange,
}: {
  ownerType: DocOwnerType;
  ownerId: string;
  yourName: string;
  title?: string;
  subtitle?: string;
  presetType?: DocType;
  /** Called with this owner's documents after every load / change. */
  onChange?: (docs: DocumentRecord[]) => void;
}) {
  const [docs, setDocs] = useState<DocumentRecord[] | null>(null);
  const [type, setType] = useState<DocType>(presetType ?? DOC_TYPES_FOR[ownerType][0]);
  const [preview, setPreview] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  const show = (all: DocumentRecord[]) => {
    const mine = all.filter((d) => d.ownerType === ownerType && d.ownerId === ownerId).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
    setDocs(mine);
    onChangeRef.current?.(mine);
  };
  useEffect(() => {
    fetchRecords<DocumentRecord>('documents')
      .then(show)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load files'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownerType, ownerId]);

  const upload = async () => {
    const file = fileInput.current?.files?.[0];
    if (!yourName.trim()) return setError('Enter your name first.');
    if (!file) return setError('Pick a file first.');
    if (file.size > MAX_FILE_BYTES) return setError('The file is bigger than 20 MB. Send a smaller copy.');
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.set('file', file);
    form.set('ownerType', ownerType);
    form.set('ownerId', ownerId);
    form.set('type', type);
    form.set('note', note.trim());
    form.set('expiresOn', expiresOn);
    form.set('uploadedBy', yourName.trim());
    try {
      const res = await fetch('/api/files', { method: 'POST', body: form });
      const data = (await res.json()) as { record?: DocumentRecord; error?: string };
      if (!res.ok || !data.record) throw new Error(data.error ?? `Upload failed (${res.status})`);
      show([data.record, ...(docs ?? [])]);
      setNote('');
      setExpiresOn('');
      if (fileInput.current) fileInput.current.value = '';
    } catch (e) {
      setError(`Not uploaded: ${e instanceof Error ? e.message : 'unknown error'}`);
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (d: DocumentRecord, status: DocumentStatus) => {
    if (!yourName.trim()) return setError('Enter your name first.');
    setBusy(true);
    setError(null);
    try {
      const saved = await saveChanges<DocumentRecord>('documents', d.id, { status }, `${DOC_TYPE_LABELS[d.type]} set to ${DOC_STATUS_LABELS[status]} (by ${yourName.trim()})`);
      show((docs ?? []).map((x) => (x.id === d.id ? saved : x)));
    } catch (e) {
      setError(`Not saved: ${e instanceof Error ? e.message : 'unknown error'}`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (d: DocumentRecord) => {
    if (!yourName.trim()) return setError('Enter your name first.');
    const why = window.prompt(`Delete “${d.fileName}” for good? Write why (needed for the change log):`);
    if (!why?.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/files/${d.id}?reason=${encodeURIComponent(`${why.trim()} (by ${yourName.trim()})`)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(((await res.json()) as { error?: string }).error ?? 'Delete failed');
      show((docs ?? []).filter((x) => x.id !== d.id));
    } catch (e) {
      setError(`Not deleted: ${e instanceof Error ? e.message : 'unknown error'}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard title={`${title}${docs ? ` (${docs.length})` : ''}`} subtitle={subtitle}>
      <div className="flex flex-col gap-3 text-sm">
        {docs === null ? (
          <p className="text-slate-500">Loading files…</p>
        ) : docs.length === 0 ? (
          <p className="text-slate-500">No files uploaded yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
            {docs.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{DOC_TYPE_LABELS[d.type]}</p>
                  <p className="truncate text-xs text-slate-500">
                    {d.fileName} · {sizeText(d.sizeBytes)} · {when(d.uploadedAt)} by {d.uploadedBy}
                    {d.expiresOn && ` · expires ${d.expiresOn}`}
                    {d.note && ` · ${d.note}`}
                  </p>
                </div>
                <StatusPill tone={DOC_STATUS_TONE[d.status]}>{DOC_STATUS_LABELS[d.status]}</StatusPill>
                <select
                  aria-label={`Status of ${d.fileName}`}
                  value={d.status}
                  disabled={busy}
                  onChange={(e) => void setStatus(d, e.target.value as DocumentStatus)}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {(['received', 'checked', 'needs_replacement'] as DocumentStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {DOC_STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
                {(d.mimeType === 'application/pdf' || (d.mimeType.startsWith('image/') && d.mimeType !== 'image/heic')) && (
                  <button type="button" aria-expanded={preview === d.id} onClick={() => setPreview(preview === d.id ? null : d.id)} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-300">
                    <Eye className="h-3.5 w-3.5" aria-hidden /> {preview === d.id ? 'Hide' : 'Preview'}
                  </button>
                )}
                <a href={`/api/files/${d.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-300">
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Open
                </a>
                <a href={`/api/files/${d.id}?download=1`} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-300">
                  <Download className="h-3.5 w-3.5" aria-hidden /> Download
                </a>
                <button type="button" disabled={busy} onClick={() => void remove(d)} aria-label={`Delete ${d.fileName}`} className="text-slate-400 hover:text-red-600">
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
                {preview === d.id && (
                  <div className="w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                    {d.mimeType === 'application/pdf' ? (
                      <iframe src={`/api/files/${d.id}`} title={`Preview of ${d.fileName}`} className="h-[480px] w-full" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/files/${d.id}`} alt={`${DOC_TYPE_LABELS[d.type]}: ${d.fileName}`} className="mx-auto max-h-[480px] object-contain" />
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="grid gap-2 border-t border-slate-200 pt-3 sm:grid-cols-2 dark:border-slate-800">
          <label>
            <span className={labelClass}>Type</span>
            <select value={type} onChange={(e) => setType(e.target.value as DocType)} className={fieldClass}>
              {DOC_TYPES_FOR[ownerType].map((t) => (
                <option key={t} value={t}>
                  {DOC_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className={labelClass}>File (PDF, photo or Word, up to 20 MB)</span>
            <input ref={fileInput} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.gif,.doc,.docx" className="w-full text-sm" />
          </label>
          <label>
            <span className={labelClass}>Note (optional)</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} className={fieldClass} />
          </label>
          <label>
            <span className={labelClass}>Expires on (optional)</span>
            <input type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} className={fieldClass} />
          </label>
        </div>
        <button type="button" disabled={busy} onClick={() => void upload()} className="inline-flex items-center gap-1.5 self-start rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          <Upload className="h-4 w-4" aria-hidden /> Upload
        </button>
        {error && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{error}</p>}
      </div>
    </SectionCard>
  );
}
