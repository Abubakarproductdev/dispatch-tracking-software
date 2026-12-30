'use client';

import { useState } from 'react';
import { Check, Navigation, TriangleAlert } from 'lucide-react';
import { SectionCard } from '@/components/ui/Controls';
import { GPS_LINE } from '@/lib/driverSheet';
import { chosenRoute, routeCheckKey, routeCheckState } from '@/lib/routeCheck';
import { hillPlace, hillText } from '@/lib/routing/hills';
import type { LoadRecord, RouteCheck } from '@/types/loadRecord';
import { Field, outlineClass, primaryClass } from './fields';
import { CopyButton } from './visuals';

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const RED = 'text-red-700 dark:text-red-400';
const AMBER = 'text-amber-800 dark:text-amber-300';

/** The driver checks the route on their own truck GPS and says what it shows. The app is not connected to that GPS. */
export function RouteCheckCard({ load, yourName, busy, onSave }: { load: LoadRecord; yourName: string; busy: boolean; onSave: (check: RouteCheck, reason: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const route = chosenRoute(load);
  const state = routeCheckState(load);
  const check = load.routeCheck;
  if (!route) return <SectionCard title="Route check on the truck GPS"><p className="text-sm">Pick the route first, in “Route and time”.</p></SectionCard>;

  const hard = route.facts?.hills?.steep.filter((h) => h.hard) ?? [];
  const message = [
    `Load ${load.brokerLoadNumber || '[number]'}: please check the route on your truck GPS.`,
    `Route: ${route.name}${route.miles === null ? '' : `, ${route.miles.toLocaleString('en-US')} miles`}`,
    ...(route.facts?.limits ?? []).map((l) => `Not allowed for this truck: ${l}`),
    ...(route.facts?.trouble ?? []).map((t) => `Watch: ${t.text}`),
    ...hard.map((h) => `Steep downhill: ${hillPlace(h)}, mile ${Math.round(h.from)}: ${hillText(h)}`),
    GPS_LINE,
    'Does your GPS show the same roads? Reply YES, or tell me what it shows.',
  ].join('\n');
  const save = (result: RouteCheck['result']) => {
    if (!yourName.trim()) return setProblem('Type your name at the top first.');
    if (result === 'different' && !note.trim()) return setProblem('Type what the GPS shows.');
    setProblem('');
    setAsking(false);
    onSave({ key: routeCheckKey(load), result, routeName: route.name, note: result === 'different' ? note.trim() : '', at: new Date().toISOString(), by: yourName.trim() }, result === 'ok' ? `Driver checked the route on the truck GPS: ${route.name}` : `Driver’s truck GPS shows another way: ${note.trim()}`);
  };

  return (
    <SectionCard title="Route check on the truck GPS">
      <div className="flex flex-col gap-3">
        <div className="flex gap-3">
          <Navigation className="mt-1 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <div>
            <p className="font-semibold">{route.name}{route.miles !== null && `, ${route.miles.toLocaleString('en-US')} miles`}</p>
            {hard.length > 0 && <p className={`text-sm font-medium ${AMBER}`}>{hard.length} downhill{hard.length === 1 ? '' : 's'} hard on the brakes</p>}
          </div>
        </div>
        {state === 'ok' && check && <p className="flex gap-2 font-semibold text-emerald-700 dark:text-emerald-400"><Check className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />Driver’s GPS shows the same way. Written down {when(check.at)} by {check.by}.</p>}
        {state === 'different' && check && <p role="status" className={`flex gap-2 font-semibold ${RED}`}><TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />The GPS shows another way: {check.note}. Agree on one route before the truck leaves.</p>}
        {state === 'changed' && check && <p role="status" className={`flex gap-2 font-semibold ${AMBER}`}><TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />The route or a stop changed after the driver checked {check.routeName}. Ask again.</p>}
        <div className="flex flex-wrap gap-2">
          <CopyButton text={message} label="Copy message for the driver" />
          {state !== 'ok' && <button type="button" disabled={busy} onClick={() => save('ok')} className={primaryClass}><Check className="h-4 w-4" aria-hidden="true" /> Driver says: same way</button>}
          {!asking && <button type="button" disabled={busy} onClick={() => setAsking(true)} className={outlineClass}>GPS shows another way</button>}
        </div>
        {asking && (
          <div className="flex flex-wrap items-end gap-2">
            <Field label="What does the GPS show?" value={note} onChange={setNote} placeholder="US-287 and not I-70" className="min-w-52 flex-1" />
            <button type="button" disabled={busy} onClick={() => save('different')} className={primaryClass}>Save</button>
            <button type="button" onClick={() => { setAsking(false); setProblem(''); }} className={outlineClass}>Cancel</button>
          </div>
        )}
        {problem && <p role="alert" className={`text-sm font-medium ${RED}`}>{problem}</p>}
        <p className="text-sm text-slate-600 dark:text-slate-300">Ask the driver by phone or text. This app is not connected to the truck’s GPS.</p>
      </div>
    </SectionCard>
  );
}
