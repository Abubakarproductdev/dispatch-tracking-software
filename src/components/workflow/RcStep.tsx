'use client';

import { DocumentsPanel } from '@/components/documents/DocumentsPanel';
import { fieldClass, outlineClass, primaryClass } from '@/components/ui/fields';
import { useYourName } from '@/components/ui/useYourName';
import { setFlow } from '@/lib/loadEdit';
import { RC_READ, RC_SIGN, correctionMessage, rcRows, rcState, type RcRow, type RcState } from '@/lib/paperwork';
import type { Verdict } from '@/lib/filters';
import type { LoadRecord } from '@/types/loadRecord';
import { Card, CopyButton, NextStep, Progress, StepPage, Tick, VERDICTS, quietClass, useLoad } from './parts';

const LOOK: Record<RcState, { verdict: Verdict; text: string }> = { same: { verdict: 'pass', text: 'Same' }, different: { verdict: 'fail', text: 'Different' }, look: { verdict: 'caution', text: 'The words differ. Is it the same?' }, open: { verdict: 'unknown', text: 'Not checked' } };

function Row({ row, load }: { row: RcRow; load: LoadRecord }) {
  const { change } = useLoad();
  const entry = load.flow!.rc[row.id] ?? { same: null, value: '' };
  const state = rcState(row, entry);
  const v = VERDICTS[LOOK[state].verdict];
  const set = (patch: Partial<typeof entry>) => change((l) => ({ flow: { ...l.flow!, rc: { ...l.flow!.rc, [row.id]: { ...(l.flow!.rc[row.id] ?? { same: null, value: '' }), ...patch } } } }));
  return (
    <li className={`grid gap-2 border-b border-slate-100 py-3 text-sm last:border-0 lg:grid-cols-[1fr_1fr_auto] lg:items-center lg:gap-4 dark:border-slate-800`}>
      <div className="flex gap-3">
        <v.icon className={`mt-0.5 h-5 w-5 shrink-0 ${v.ink}`} aria-label={LOOK[state].text} />
        <div className="min-w-0"><p className="text-slate-600 dark:text-slate-300">{row.label}</p><p className={`break-words ${row.agreed ? 'font-semibold' : 'text-slate-500 dark:text-slate-400'}`}>{row.agreed || 'Nothing noted'}</p></div>
      </div>
      <input aria-label={`${row.label} on the paper`} placeholder="On the paper (only if it differs)" value={entry.value} onChange={(e) => set({ value: e.target.value, same: null })} className={fieldClass} />
      <div className="flex gap-2">
        <button type="button" aria-pressed={state === 'same'} onClick={() => set({ same: entry.same === true ? null : true })} className={state === 'same' ? primaryClass : outlineClass}>Same</button>
        <button type="button" aria-pressed={state === 'different'} onClick={() => set({ same: entry.same === false ? null : false })} className={state === 'different' ? `${outlineClass} !border-red-700 !bg-red-700 !text-white` : outlineClass}>Different</button>
      </div>
    </li>
  );
}

export function RcStep() {
  const { load, carrier, change } = useLoad();
  const [yourName] = useYourName();
  if (!load) return <StepPage slug="rate-confirmation" needsLoad>{null}</StepPage>;
  const rows = rcRows(load, carrier);
  const states = rows.map((r) => rcState(r, load.flow!.rc[r.id]));
  const wrong = states.filter((s) => s === 'different').length;
  const open = states.filter((s) => s === 'open' || s === 'look').length;
  const message = correctionMessage(load, rows);
  const v = VERDICTS[wrong ? 'fail' : open ? 'unknown' : 'pass'];
  return (
    <StepPage slug="rate-confirmation" needsLoad action={<NextStep slug="dispatch" strong={!wrong && !open} />}>
      <div className="flex flex-col gap-4">
        <section className={`rounded-xl p-4 ${v.box}`}>
          <p className="flex items-center gap-2 text-xl font-bold"><v.icon className="h-6 w-6 shrink-0" aria-hidden /> {wrong ? `Do not sign yet: ${wrong} ${wrong === 1 ? 'thing is' : 'things are'} different` : open ? `${open} of ${rows.length} still to check` : 'Everything is as agreed'}</p>
          {message && <div className="mt-3"><pre className="mb-3 rounded-lg bg-white/70 p-3 font-sans text-sm whitespace-pre-wrap dark:bg-slate-900/60">{message}</pre><CopyButton text={message} label="Copy the message to the broker" strong /></div>}
        </section>
        <Card title="Agreed, and on the paper" aside={<Progress done={rows.length - open} all={rows.length} what="checked" />}>
          <ul>{rows.map((r) => <Row key={r.id} row={r} load={load} />)}</ul>
        </Card>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card title="Read these rules on it"><ul>{RC_READ.map((s) => <Tick key={s.id} {...s} />)}</ul>
            <label className="mt-3 block text-sm font-medium"><span className="mb-1 block">Rules to remember</span><textarea rows={3} value={load.flow!.rcNotes} onChange={(e) => change(setFlow({ rcNotes: e.target.value }))} className={fieldClass} /></label>
          </Card>
          <Card title="Sign and send back"><ul>{RC_SIGN.map((s) => <Tick key={s.id} {...s} />)}</ul><p className={`mt-2 ${quietClass}`}>The carrier signs. You may sign only if the carrier gave you that right in writing.</p></Card>
        </div>
        <DocumentsPanel key={load.id} ownerType="load" ownerId={load.id} yourName={yourName} title="Files of this load" subtitle="Save the rate confirmation here, and the signed copy." presetType="rate_confirmation" />
      </div>
    </StepPage>
  );
}
