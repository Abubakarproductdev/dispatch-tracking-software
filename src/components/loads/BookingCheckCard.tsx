'use client';

import { useState } from 'react';
import { CheckCircle2, ChevronDown, CircleAlert, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { SectionCard, inputClassName } from '@/components/ui/Controls';
import { GROUP_LABELS, summarize, type BookingCheckItem, type CheckGroup, type Light } from '@/lib/bookingCheck';
import type { CheckMark, CheckOverride } from '@/types/loadRecord';

const LIGHT: Record<Light, { icon: typeof CheckCircle2; text: string; ring: string; word: string }> = {
  green: { icon: CheckCircle2, text: 'text-emerald-700 dark:text-emerald-300', ring: 'border-emerald-200 dark:border-emerald-900', word: 'Green' },
  yellow: { icon: CircleAlert, text: 'text-amber-700 dark:text-amber-300', ring: 'border-amber-300 dark:border-amber-800', word: 'Yellow' },
  red: { icon: XCircle, text: 'text-red-700 dark:text-red-300', ring: 'border-red-300 dark:border-red-800', word: 'Red' },
};

function Row({
  item,
  yourName,
  busy,
  onTick,
  onOverride,
}: {
  item: BookingCheckItem;
  yourName: string;
  busy: boolean;
  onTick: (done: boolean) => void;
  onOverride: (o: CheckOverride | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [authorizedBy, setAuthorizedBy] = useState('');
  const l = LIGHT[item.light];
  const Icon = l.icon;
  const canAllow = item.critical && item.light !== 'green' && item.overridable && !item.override;
  return (
    <li className={`rounded-lg border bg-white dark:bg-slate-900 ${l.ring}`}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-[52px] w-full items-center gap-3 px-3 py-2 text-left">
        <Icon className={`h-6 w-6 shrink-0 ${l.text}`} aria-label={l.word} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold leading-tight">{item.label.replace(' (checked by you)', '')}{item.critical && item.light !== 'green' && <span className="text-red-600" title="Must pass before booking"> *</span>}</span>
          <span className="block truncate text-sm text-slate-600 dark:text-slate-400">{item.override ? `Exception: ${item.override.authorizedBy}` : item.detail}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
      <div className="border-t border-slate-100 px-3 py-3 dark:border-slate-800">
        <div className="min-w-0">
          <p className="text-sm text-slate-700 dark:text-slate-300">{item.detail}</p>
          {item.light !== 'green' && <p className="mt-1 text-sm"><strong>Fix:</strong> {item.fix}</p>}
          {item.override && (
            <p className="mt-1 rounded bg-amber-50 p-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              Exception allowed by {item.override.authorizedBy} ({item.override.by}, {new Date(item.override.at).toLocaleString()}): {item.override.reason}{' '}
              <button type="button" disabled={busy} onClick={() => onOverride(null)} className="font-semibold underline">Remove</button>
            </p>
          )}
          {item.critical && item.light !== 'green' && !item.overridable && (
            <p className="mt-1 text-xs font-semibold text-red-700 dark:text-red-300">Safety or legal: no exception possible.</p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {item.manual && (
              <button
                type="button"
                disabled={busy || !yourName.trim()}
                onClick={() => onTick(!item.tick)}
                className="min-h-[36px] rounded-lg border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                {item.tick ? 'Undo “I checked it”' : 'I checked it'}
              </button>
            )}
            {canAllow && !asking && (
              <button type="button" disabled={busy} onClick={() => setAsking(true)} className="min-h-[36px] rounded-lg border border-amber-400 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-50 dark:text-amber-200 dark:hover:bg-amber-950/40">
                Allow an exception
              </button>
            )}
          </div>
          {asking && (
            <div className="mt-2 grid grid-cols-1 gap-2 rounded-lg border border-amber-300 p-2 sm:grid-cols-[1fr_200px_auto] sm:items-end dark:border-amber-800">
              <label className="text-xs font-medium">
                Why it is safe to book anyway
                <input value={reason} onChange={(e) => setReason(e.target.value)} className={inputClassName} placeholder="e.g. Broker sends the appointment time by noon" />
              </label>
              <label className="text-xs font-medium">
                Allowed by (name)
                <input value={authorizedBy} onChange={(e) => setAuthorizedBy(e.target.value)} className={inputClassName} placeholder="Owner or lead dispatcher" />
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy || reason.trim().length < 5 || !authorizedBy.trim() || !yourName.trim()}
                  onClick={() => {
                    onOverride({ reason: reason.trim(), authorizedBy: authorizedBy.trim(), by: yourName.trim(), at: new Date().toISOString() });
                    setAsking(false);
                  }}
                  className="min-h-[40px] rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Save exception
                </button>
                <button type="button" onClick={() => setAsking(false)} className="min-h-[40px] px-2 text-xs font-semibold">Cancel</button>
              </div>
            </div>
          )}
        </div>
      </div>
      )}
    </li>
  );
}

/** Carrier, broker and load checks with a light each. Booking waits for every “must pass” check. */
export function BookingCheckCard({
  items,
  yourName,
  busy,
  onTick,
  onOverride,
}: {
  items: BookingCheckItem[];
  yourName: string;
  busy: boolean;
  onTick: (checkId: string, mark: CheckMark | null) => void;
  onOverride: (itemId: string, o: CheckOverride | null) => void;
}) {
  const s = summarize(items);
  const total = items.length || 1;
  return (
    <SectionCard
      title="Booking check"
      subtitle="The app cannot look up authority, insurance or credit. You check them on the official sites and tick."
    >
      <div className="mb-4 flex flex-col gap-2">
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="img" aria-label={`${s.green} green, ${s.yellow} yellow, ${s.red} red`}>
          <div className="bg-emerald-500 transition-[width] duration-500" style={{ width: `${(s.green / total) * 100}%` }} />
          <div className="bg-amber-400 transition-[width] duration-500" style={{ width: `${(s.yellow / total) * 100}%` }} />
          <div className="bg-red-500 transition-[width] duration-500" style={{ width: `${(s.red / total) * 100}%` }} />
        </div>
        <p className={`flex items-center gap-2 text-sm font-semibold ${s.blocking.length ? 'text-red-700 dark:text-red-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
          {s.blocking.length ? <ShieldAlert className="h-5 w-5" aria-hidden="true" /> : <ShieldCheck className="h-5 w-5" aria-hidden="true" />}
          {s.blocking.length
            ? `Do not book yet: ${s.blocking.length} left *`
            : 'Ready to book'}
          <span className="font-normal text-slate-500">{s.green} green · {s.yellow} yellow · {s.red} red</span>
        </p>
        {!yourName.trim() && <p className="text-xs text-amber-800 dark:text-amber-300">Type your name at the top of the page to tick checks.</p>}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {(Object.keys(GROUP_LABELS) as CheckGroup[]).map((g) => {
          const list = items.filter((i) => i.group === g);
          return (
            <section key={g} aria-label={`${GROUP_LABELS[g]} checks`}>
              <h3 className="mb-2 text-sm font-bold">
                {GROUP_LABELS[g]} <span className="font-normal text-slate-500">({list.filter((i) => i.light === 'green').length}/{list.length} green)</span>
              </h3>
              <ul className="flex flex-col gap-2">
                {list.map((item) => (
                  <Row
                    key={item.id}
                    item={item}
                    yourName={yourName}
                    busy={busy}
                    onTick={(done) => item.manual && onTick(item.manual, done ? { by: yourName.trim(), at: new Date().toISOString() } : null)}
                    onOverride={(o) => onOverride(item.id, o)}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </SectionCard>
  );
}
