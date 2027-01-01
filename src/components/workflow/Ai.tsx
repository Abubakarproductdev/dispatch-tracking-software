'use client';

/** The AI on top of the three filters, and the card with what is known about the towns of this load. */
import { useState } from 'react';
import { Banknote, CircleCheck, Construction, Lightbulb, Mountain, ParkingCircle, Receipt, ScrollText, ShieldAlert, Sparkles, Sprout, TrafficCone, TriangleAlert, Truck, type LucideIcon } from 'lucide-react';
import { primaryClass, outlineClass } from '@/components/ui/fields';
import { askAi } from '@/lib/api';
import { askOf, canAsk, keyOf } from '@/lib/ai/ask';
import { runRules, type FilterInput, type FilterResult } from '@/lib/filters';
import { laneFacts, sourceOf, type Fact, type Topic } from '@/lib/knowledge';
import { cityOf, firstPickup, lastDelivery, routeOf } from '@/lib/loads';
import { setFlow } from '@/lib/loadEdit';
import type { AiAnswer, AiPoint } from '@/types/ai';
import type { LoadRecord } from '@/types/loadRecord';
import { inputOf } from './input';
import { Card, quietClass, type LoadTools } from './parts';
import { useRoute } from './useRoute';

/** The saved AI answer, when it was given for exactly these numbers. */
export function freshAi(input: FilterInput, rules: FilterResult[]): AiAnswer | null {
  const saved = input.load.flow?.ai ?? null;
  return saved && canAsk(input) && saved.key === keyOf(askOf(input, rules)) ? saved : null;
}

const POINT: Record<AiPoint['kind'], { icon: LucideIcon; ink: string; label: string }> = {
  good: { icon: CircleCheck, ink: 'text-green-700 dark:text-green-400', label: 'Good' },
  risk: { icon: TriangleAlert, ink: 'text-amber-700 dark:text-amber-400', label: 'Risk' },
  tip: { icon: Lightbulb, ink: 'text-blue-700 dark:text-blue-300', label: 'Tip' },
};

/** What the AI adds to one filter. */
export function AiNote({ result }: { result: FilterResult }) {
  if (!result.ai) return null;
  return (
    <div className="mb-3 rounded-lg bg-blue-50 p-3 text-sm dark:bg-blue-950/40">
      <p className="flex items-start gap-2 font-semibold"><Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-blue-700 dark:text-blue-300" aria-hidden /><span><span className="sr-only">AI: </span>{result.ai.summary || 'The AI says'}</span></p>
      <ul className="mt-2 space-y-2">
        {result.ai.points.map((p) => {
          const k = POINT[p.kind];
          return (
            <li key={p.text} className="flex gap-2">
              <k.icon className={`mt-0.5 h-4 w-4 shrink-0 ${k.ink}`} aria-label={k.label} />
              <span className="min-w-0">{p.text}
                <span className="block text-xs text-slate-600 dark:text-slate-300">{p.sources.map((s, i) => <span key={s.name}>{i > 0 && ' · '}{s.href ? <a href={s.href} target="_blank" rel="noreferrer" className="underline">{s.name}</a> : s.name}</span>)}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const ROUTE_AGE = 2 * 3_600_000;

/** One button: works out the route when it is missing, then asks the AI about all three filters at once. */
export function AiButton({ tools, now, answer, main }: { tools: LoadTools & { load: LoadRecord }; now: number; answer: AiAnswer | null; main: boolean }) {
  const { load, change } = tools;
  const r = useRoute(tools);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState('');
  const input = inputOf(tools, now);
  const old = !answer && load.flow?.ai;

  const ask = async () => {
    setProblem('');
    if (!canAsk(input)) return setProblem('Type the pickup and the delivery with their states first. Without them the AI could only guess.');
    setAsking(true);
    try {
      // The live facts come first: miles, tolls, traffic, hills, ice and road limits.
      // A route older than two hours, or asking again, gets today's traffic and weather first.
      let latest = load;
      if (answer || !routeOf(load)?.timed || Date.now() - Date.parse(load.plan?.trip?.at ?? '') > ROUTE_AGE) {
        const edit = await r.work();
        if (edit) latest = { ...load, ...edit(load) };
      }
      const question = { ...input, load: latest };
      const body = askOf(question, runRules(question));
      const reply = await askAi(body);
      change(setFlow({ ai: { ...reply, key: keyOf(body) } }));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'The AI did not answer. Try again.');
    }
    setAsking(false);
  };

  return (
    <div className="w-full">
      <button type="button" disabled={asking} onClick={() => void ask()} className={main && !answer ? primaryClass : outlineClass}><Sparkles className="h-4 w-4" aria-hidden /> {asking ? (r.working ? 'Working out the route…' : 'The AI is thinking…') : answer ? 'Ask the AI again' : 'Check with AI'}</button>
      <p className="mt-1 text-xs" role="status">
        {asking ? 'This takes up to a minute.' : answer ? `${answer.model}, ${new Date(answer.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}. It knows your route and what is usual, not today’s market. You decide.` : old ? 'The load changed after the last AI check, so that answer is not used. Check again.' : ''}
      </p>
      {problem && <p role="alert" className="mt-1 text-sm font-semibold text-red-800 dark:text-red-300">{problem}</p>}
      {r.problem && !asking && <p role="alert" className="mt-1 text-sm">The AI had no route: {r.problem}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Know the area
// ---------------------------------------------------------------------------

const TOPIC: Record<Topic, { icon: LucideIcon; label: string }> = {
  freight: { icon: Truck, label: 'Loads in and out' }, season: { icon: Sprout, label: 'Season' }, rate: { icon: Banknote, label: 'Pay out of there' }, traffic: { icon: TrafficCone, label: 'Time and traffic' }, streets: { icon: Construction, label: 'Streets' },
  theft: { icon: ShieldAlert, label: 'Theft' }, parking: { icon: ParkingCircle, label: 'Parking' }, tolls: { icon: Receipt, label: 'Tolls' }, tax: { icon: Receipt, label: 'Mile tax' }, hills: { icon: Mountain, label: 'Mountains' }, rules: { icon: ScrollText, label: 'Rules' },
};
const LEVEL: Record<Fact['level'], { ink: string; word: string }> = {
  good: { ink: 'text-green-700 dark:text-green-400', word: 'Good' }, info: { ink: 'text-slate-500 dark:text-slate-400', word: '' }, watch: { ink: 'text-amber-700 dark:text-amber-400', word: 'Watch' }, bad: { ink: 'text-red-700 dark:text-red-400', word: 'Hard' },
};

/** Freight going out against coming in. */
function Balance({ out }: { out: number }) {
  const share = Math.round(out * 100);
  return (
    <span className="mt-1 block max-w-xs" role="img" aria-label={`${share}% of the truck freight goes out, ${100 - share}% comes in`}>
      <span className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"><span className="bg-blue-600 dark:bg-blue-400" style={{ width: `${share}%` }} /><span className="flex-1 bg-slate-300 dark:bg-slate-600" /></span>
      <span className="mt-0.5 flex justify-between text-xs text-slate-600 dark:text-slate-300"><span>Out {share}%</span><span>In {100 - share}%</span></span>
    </span>
  );
}

function FactList({ facts }: { facts: Fact[] }) {
  return (
    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
      {facts.map((f) => {
        const t = TOPIC[f.topic];
        const s = sourceOf(f.source);
        const href = f.href || s.href;
        return (
          <li key={f.text} className="flex gap-3 py-2 text-sm">
            <t.icon className={`mt-0.5 h-5 w-5 shrink-0 ${LEVEL[f.level].ink}`} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-slate-600 dark:text-slate-300">{t.label}{LEVEL[f.level].word && <span className={`ml-2 font-semibold ${LEVEL[f.level].ink}`}>{LEVEL[f.level].word}</span>}</p>
              <p>{f.text}</p>
              {f.out !== undefined && <Balance out={f.out} />}
              <p className="text-xs text-slate-500 dark:text-slate-400">{href ? <a href={href} target="_blank" rel="noreferrer" className="underline">{s.name}</a> : s.name}, {s.date}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function AreaCard({ input }: { input: FilterInput }) {
  const [tab, setTab] = useState<Fact['about']>('delivery');
  const ask = askOf(input, []);
  const facts = laneFacts({ ...ask, now: input.now });
  if (!facts.length) return null;
  const name = { delivery: cityOf(lastDelivery(input.load)) || 'Delivery', pickup: cityOf(firstPickup(input.load)) || 'Pickup', way: 'On the way' };
  const tabs = (['delivery', 'pickup', 'way'] as const).filter((t) => facts.some((f) => f.about === t));
  const open = tabs.includes(tab) ? tab : tabs[0];
  return (
    <Card title="Know the area">
      <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="Which place">
        {tabs.map((t) => <button key={t} type="button" aria-pressed={t === open} onClick={() => setTab(t)} className={`min-h-[44px] rounded-full border-2 px-4 text-sm font-semibold ${t === open ? 'border-blue-600 text-blue-800 dark:text-blue-200' : 'border-slate-200 dark:border-slate-700'}`}>{name[t]}</button>)}
      </div>
      <FactList facts={facts.filter((f) => f.about === open)} />
      <p className={`mt-2 ${quietClass}`}>What is usual there, not live. {ask.way ? '' : 'Work out the route for the real tolls, traffic and hills.'}</p>
    </Card>
  );
}
