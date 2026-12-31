'use client';

import { CircleAlert, CircleCheck, Download } from 'lucide-react';
import { DocumentsPanel } from '@/components/documents/DocumentsPanel';
import { Field, cardClass } from '@/components/ui/fields';
import { useYourName } from '@/components/ui/useYourName';
import { neededPapers, paperState } from '@/lib/carrierSummary';
import { DOC_TYPE_LABELS } from '@/lib/documents';
import { loadName } from '@/lib/loads';
import { SETUP_STEPS, packetDetails, setupBefore } from '@/lib/paperwork';
import { Card, CarrierLink, CopyButton, Facts, NextStep, Progress, StepPage, Tick, linkClass, quietClass, useLoad } from './parts';
import { useDocs } from './useDocs';

const STATE = { have: 'Ready', expired: 'Expired', asked: 'Asked for', missing: 'Missing' } as const;

export function SetupStep() {
  const { load, loads, carrier, change } = useLoad();
  const [yourName] = useYourName();
  const { docs, failed } = useDocs();
  if (!load) return <StepPage slug="carrier-setup" needsLoad>{null}</StepPage>;
  const before = setupBefore(load, loads, carrier?.id ?? null);
  const done = SETUP_STEPS.filter((s) => load.checks[s.id]).length;
  const details = carrier ? packetDetails(carrier) : [];
  const missing = details.filter((d) => !d.text.trim());
  const mine = (docs ?? []).filter((d) => d.ownerId === carrier?.id);
  const papers = carrier ? neededPapers(carrier).map((type) => ({ type, state: paperState(carrier, mine, type), file: mine.filter((d) => d.type === type).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))[0] })) : [];
  const packet = load.flow!.packet;
  const setPacket = (patch: Partial<typeof packet>) => change((l) => ({ flow: { ...l.flow!, packet: { ...l.flow!.packet, ...patch } } }));
  const ready = Boolean(load.checks['setup:approved']);
  return (
    <StepPage slug="carrier-setup" needsLoad action={<NextStep slug="rate-confirmation" strong={ready} />}>
      <div className="flex flex-col gap-4">
        {before && !ready && (
          <p className="flex items-start gap-3 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"><CircleCheck className="h-5 w-5 shrink-0" aria-hidden /> <span><strong>Already set up with {load.brokerName || 'this broker'}</strong> on load {loadName(before)}. Ask the broker if anything is still needed.</span></p>
        )}
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card title={`Packet from ${load.brokerName || 'the broker'}`} aside={<Progress done={done} all={SETUP_STEPS.length} what="done" />}>
            <ul>{SETUP_STEPS.map((s) => <Tick key={s.id} {...s} />)}</ul>
            <div className="mt-3"><Field label="Send it to (email or link)" value={packet.sendTo} onChange={(sendTo) => setPacket({ sendTo })} /></div>
            <label className="mt-3 block text-sm font-medium"><span className="mb-1 block">Notes</span><textarea rows={2} value={packet.notes} onChange={(e) => setPacket({ notes: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" /></label>
          </Card>
          {!carrier ? <p className={cardClass}>Pick a carrier on top to see its details and papers here. <CarrierLink>Open Carrier Assignment</CarrierLink></p> : (
            <div className="flex flex-col gap-4">
              <Card title="Papers to send" aside={docs && <Progress done={papers.filter((p) => p.state === 'have').length} all={papers.length} what="ready" />}>
                {failed ? <p role="alert" className="text-sm text-red-700 dark:text-red-400">The files could not be read. Reload the page to try again.</p> : docs === null ? <p className={quietClass}>Opening the files…</p> : (
                  <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
                    {papers.map((p) => (
                      <li key={p.type} className="flex min-h-[44px] items-center gap-3 py-1">
                        {p.state === 'have' ? <CircleCheck className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden /> : <CircleAlert className="h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />}
                        <span className="flex-1"><strong>{DOC_TYPE_LABELS[p.type]}</strong> <span className="text-slate-600 dark:text-slate-300">{STATE[p.state]}</span></span>
                        {p.file ? <a href={`/api/files/${p.file.id}?download=1`} className={`inline-flex min-h-[44px] items-center gap-1 ${linkClass}`}><Download className="h-4 w-4" aria-hidden /> Download</a> : <CarrierLink>Add it</CarrierLink>}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card title="Details they ask for" aside={<CopyButton text={details.filter((d) => d.text.trim()).map((d) => `${d.label}: ${d.text}`).join('\n')} label="Copy all" />}>
                {missing.length > 0 && <p className="mb-2 text-sm">Missing: {missing.map((m) => (/^[A-Z]{2}/.test(m.label) ? m.label : m.label.toLowerCase())).join(', ')}. <CarrierLink>Fill in</CarrierLink></p>}
                <Facts rows={details} />
                <p className={`mt-2 ${quietClass}`}>Give bank numbers to the broker yourself. They are not kept in this app.</p>
              </Card>
            </div>
          )}
        </div>
        <DocumentsPanel key={load.id} ownerType="load" ownerId={load.id} yourName={yourName} title="Files of this load" subtitle="Save the packet here, empty and signed." presetType="carrier_packet" />
      </div>
    </StepPage>
  );
}
