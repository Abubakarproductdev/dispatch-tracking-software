'use client';

import { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { SectionCard } from '@/components/ui/Controls';
import { StatusPill } from '@/components/records/RecordParts';
import { RC_ITEMS, approvalState, materialTerms, rcCorrectionMessage, rcState } from '@/lib/booking';
import { formatCurrency } from '@/lib/calculations';
import { todayLocal } from '@/lib/carrierReadiness';
import type { CarrierApproval, CarrierDecision, LoadRecord, RcCheck, RcItem } from '@/types/loadRecord';

const fieldClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950';
const labelClass = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500';
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const METHOD_LABELS: Record<CarrierApproval['method'], string> = { phone: 'Phone call', text: 'Text message', email: 'Email', in_person: 'In person' };

export function CarrierOkCard({
  load,
  yourName,
  busy,
  onDecide,
}: {
  load: LoadRecord;
  yourName: string;
  busy: boolean;
  onDecide: (approval: CarrierApproval) => void;
}) {
  const [person, setPerson] = useState('');
  const [method, setMethod] = useState<CarrierApproval['method']>('phone');
  const [rateText, setRateText] = useState(load.call.rate.brokerBaseRate?.toString() ?? '');
  const [conditions, setConditions] = useState('');
  const [error, setError] = useState<string | null>(null);

  const state = approvalState(load);
  const a = load.carrierApproval;

  const decide = (decision: CarrierDecision) => {
    if (!yourName.trim()) return setError('Enter your name at the top of the page first.');
    if (!person.trim()) return setError('Enter who at the carrier answered.');
    const rate = rateText.trim() === '' ? null : Number(rateText);
    if (decision === 'approved' && (rate === null || !Number.isFinite(rate) || rate < 0)) return setError('Enter the exact rate the carrier approved.');
    if (decision === 'needs_clarification' && !conditions.trim()) return setError('Write what the carrier wants to know.');
    setError(null);
    onDecide({
      decision,
      carrierPerson: person.trim(),
      method,
      approvedRate: decision === 'approved' ? rate : null,
      conditions: conditions.trim(),
      recordedBy: yourName.trim(),
      at: new Date().toISOString(),
      terms: materialTerms(load),
    });
    setConditions('');
  };

  const rate = rateText.trim() === '' ? null : Number(rateText);
  const rateDiffers = rate !== null && load.call.rate.brokerBaseRate !== null && rate !== load.call.rate.brokerBaseRate;

  return (
    <SectionCard title="Carrier OK" subtitle="The carrier must say yes to this exact load and rate before it can be booked.">
      {a && (
        <div
          className={`mb-4 rounded-lg p-3 text-sm ${
            state.state === 'approved'
              ? 'bg-green-50 dark:bg-green-950/40'
              : state.state === 'needs_clarification'
                ? 'bg-amber-50 dark:bg-amber-950/40'
                : 'bg-red-50 dark:bg-red-950/40'
          }`}
        >
          <p className="font-semibold">
            {state.state === 'approved' && 'Approved'}
            {state.state === 'stale' && 'Approval no longer counts'}
            {state.state === 'rejected' && 'Carrier rejected this load'}
            {state.state === 'needs_clarification' && 'Carrier asked a question'}
          </p>
          <p>
            {a.carrierPerson} · {METHOD_LABELS[a.method]} · {when(a.at)} · recorded by {a.recordedBy}
            {a.approvedRate !== null && ` · rate ${formatCurrency(a.approvedRate)}`}
          </p>
          {a.conditions && <p>Note: {a.conditions}</p>}
          {state.state === 'stale' && (
            <p className="mt-1 font-semibold text-red-800 dark:text-red-300">Changed since then: {state.changes.join(', ')}. Ask the carrier again.</p>
          )}
        </div>
      )}

      {state.state !== 'approved' && state.state !== 'rejected' && (
        <div className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className={labelClass}>Who at the carrier answered</span>
              <input value={person} onChange={(e) => setPerson(e.target.value)} placeholder="e.g. Mike (owner)" className={fieldClass} />
            </label>
            <label>
              <span className={labelClass}>How</span>
              <select value={method} onChange={(e) => setMethod(e.target.value as CarrierApproval['method'])} className={fieldClass}>
                {Object.entries(METHOD_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </label>
            <label>
              <span className={labelClass}>Exact rate approved ($)</span>
              <input value={rateText} onChange={(e) => setRateText(e.target.value)} inputMode="decimal" className={fieldClass} />
              {rateDiffers && <span className="mt-1 block text-xs text-amber-700 dark:text-amber-400">Different from the broker rate on the load ({formatCurrency(load.call.rate.brokerBaseRate)}).</span>}
            </label>
            <label>
              <span className={labelClass}>Conditions / question</span>
              <input value={conditions} onChange={(e) => setConditions(e.target.value)} placeholder="e.g. Only if pickup is before noon" className={fieldClass} />
            </label>
          </div>
          {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => decide('approved')} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-50">
              <Check className="h-4 w-4" aria-hidden="true" /> Carrier approved
            </button>
            <button type="button" disabled={busy} onClick={() => decide('needs_clarification')} className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">
              Carrier has a question
            </button>
            <button type="button" disabled={busy} onClick={() => decide('rejected')} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-300 px-4 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950/40">
              <X className="h-4 w-4" aria-hidden="true" /> Carrier rejected
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">“Carrier rejected” moves the load to Carrier rejected, so it cannot be booked.</p>
        </div>
      )}
    </SectionCard>
  );
}

export function RcCheckCard({
  load,
  yourName,
  busy,
  onSave,
}: {
  load: LoadRecord;
  yourName: string;
  busy: boolean;
  onSave: (rcCheck: RcCheck, reason: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const rc = load.rcCheck;
  const state = rcState(load);
  const noName = !yourName.trim();

  const blank = (): RcCheck => ({ receivedOn: todayLocal(), items: {}, note: '', checkedBy: yourName.trim(), checkedAt: null, correctionRequestedAt: null, terms: null });

  const setItem = (id: RcItem, value: 'matches' | 'wrong') => {
    if (!rc) return;
    const label = RC_ITEMS.find((i) => i.id === id)?.label ?? id;
    onSave(
      { ...rc, items: { ...rc.items, [id]: value }, checkedBy: yourName.trim(), checkedAt: new Date().toISOString(), terms: materialTerms(load) },
      `RC: “${label}” ${value === 'matches' ? 'matches' : 'is wrong'}`
    );
  };

  return (
    <SectionCard title="Rate confirmation check" subtitle="Compare every line of the broker’s RC with the load before signing.">
      {!rc || !rc.receivedOn ? (
        <div className="flex flex-col items-start gap-2 text-sm">
          <p>No rate confirmation yet.</p>
          <button type="button" disabled={busy || noName} onClick={() => onSave(blank(), 'RC received')} className="inline-flex min-h-[40px] items-center rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
            RC received today
          </button>
          {noName && <p className="text-xs text-amber-700 dark:text-amber-400">Enter your name at the top of the page first.</p>}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Received {rc.receivedOn}</span>
            {state.state === 'ok' && <StatusPill tone="green">All matches</StatusPill>}
            {state.state === 'checking' && <StatusPill tone="amber">{state.left} left to check</StatusPill>}
            {state.state === 'wrong' && <StatusPill tone="red">Has mistakes</StatusPill>}
            {state.state === 'stale' && <StatusPill tone="red">Out of date</StatusPill>}
          </div>

          {state.state === 'stale' && (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300">
              The load changed after this RC was checked ({state.changes.join(', ')}). Get a revised RC from the broker, then press “New RC received”.
            </p>
          )}

          <ul className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
            {RC_ITEMS.map((item) => {
              const v = rc.items[item.id];
              return (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className={v === 'wrong' ? 'font-semibold text-red-700 dark:text-red-400' : ''}>{item.label}</span>
                  <span className="flex gap-1" role="group" aria-label={item.label}>
                    <button
                      type="button"
                      aria-pressed={v === 'matches'}
                      disabled={busy || noName}
                      onClick={() => setItem(item.id, 'matches')}
                      className={`rounded-md border px-2.5 py-1 text-xs font-semibold disabled:opacity-50 ${v === 'matches' ? 'border-green-700 bg-green-700 text-white' : 'border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'}`}
                    >
                      Matches
                    </button>
                    <button
                      type="button"
                      aria-pressed={v === 'wrong'}
                      disabled={busy || noName}
                      onClick={() => setItem(item.id, 'wrong')}
                      className={`rounded-md border px-2.5 py-1 text-xs font-semibold disabled:opacity-50 ${v === 'wrong' ? 'border-red-700 bg-red-700 text-white' : 'border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'}`}
                    >
                      Wrong
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>

          <label className="text-sm">
            <span className={labelClass}>What is wrong (for the broker)</span>
            <input
              defaultValue={rc.note}
              key={rc.note}
              onBlur={(e) => e.target.value !== rc.note && onSave({ ...rc, note: e.target.value }, 'RC note updated')}
              placeholder="e.g. RC says $1,900, we agreed $2,100"
              className={fieldClass}
            />
          </label>

          {state.state === 'wrong' && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm dark:border-red-900 dark:bg-red-950/40">
              <p className="font-semibold text-red-800 dark:text-red-300">Ask the broker to correct the RC. Don’t sign it yet.</p>
              <textarea readOnly rows={6} value={rcCorrectionMessage(load)} className={`${fieldClass} mt-2 font-mono text-xs`} aria-label="Message to the broker" />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(rcCorrectionMessage(load)).then(() => setCopied(true));
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" /> {copied ? 'Copied' : 'Copy message'}
                </button>
                <button
                  type="button"
                  disabled={busy || noName}
                  onClick={() => onSave({ ...rc, correctionRequestedAt: new Date().toISOString() }, 'Asked broker to correct the RC')}
                  className="inline-flex min-h-[36px] items-center rounded-lg bg-red-700 px-3 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  I sent it to the broker
                </button>
                {rc.correctionRequestedAt && <span className="text-xs">Correction requested {when(rc.correctionRequestedAt)}</span>}
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={busy || noName}
            onClick={() => onSave(blank(), 'New (revised) RC received: check it again')}
            className="self-start text-sm font-semibold text-blue-700 hover:underline disabled:opacity-50 dark:text-blue-300"
          >
            New RC received (start the check again)
          </button>
        </div>
      )}
    </SectionCard>
  );
}
