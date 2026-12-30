'use client';

import { useState, type PointerEvent } from 'react';
import { ArrowDownRight, ArrowUpRight, ExternalLink, Link2, Mountain, MoveDown, MoveUp, TriangleAlert, type LucideIcon } from 'lucide-react';
import { cardClass } from '@/components/loads/fields';
import { hillPlace, hillText, worstDown } from '@/lib/routing/hills';
import { chainRules, roadPages } from '@/lib/routing/roadRules';
import type { RouteHill, RouteHills } from '@/types/trip';

const QUIET = 'text-slate-600 dark:text-slate-300';
const AMBER = 'text-amber-800 dark:text-amber-300';
const DOWN = 'bg-[#c2410c] dark:bg-[#e0692a]';
const UP = 'bg-[#2563eb] dark:bg-[#3b82f6]';
const ft = (n: number) => `${n.toLocaleString('en-US')} ft`;
const FEW = 6;

/** Mountains on one route: the height of the road, the steep parts, and what the states ask for in winter. */
export function HillsCard({ hills, states, miles, when, start }: { hills: RouteHills | null; states: string[]; miles: number; when: number; /** "the pickup": where the miles are counted from. */ start: string }) {
  const [all, setAll] = useState(false);
  const pages = roadPages(states);
  const chains = chainRules(states, when);
  const worst = worstDown(hills);
  // The hard downhills are always in the short list.
  const few = hills ? [...hills.steep].sort((a, b) => Number(b.hard) - Number(a.hard) || Number(b.down) - Number(a.down) || b.feet - a.feet).slice(0, FEW) : [];
  const listed = hills && (all ? hills.steep : hills.steep.filter((h) => few.includes(h)));
  return (
    <section className={cardClass}>
      <h3 className="mb-4 flex items-center gap-2 text-lg font-bold"><Mountain className="h-5 w-5 text-blue-600 dark:text-blue-400" aria-hidden="true" /> Hills and mountains</h3>
      {!hills || !listed ? <p className={AMBER}>The road heights are not known for this route. Check the hills on the truck GPS.</p> : (
        <>
          <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Fact icon={MoveUp} name="Climbs in all" value={ft(hills.up)} />
            <Fact icon={MoveDown} name="Drops in all" value={ft(hills.down)} />
            <Fact icon={Mountain} name="Highest, about" value={ft(hills.highest)} more={hills.highestNear && `Near ${hills.highestNear}`} />
            <Fact icon={ArrowDownRight} name="Steepest downhill" value={worst ? `${worst.steepest}%` : 'None'} more={worst ? hillPlace(worst) : 'No long steep one'} />
          </dl>
          <HeightChart hills={hills} miles={miles} start={start} />
          {hills.steep.length > 0 ? (
            <>
              <ul className="mt-4 flex flex-col gap-3">
                {listed.map((h) => (
                  <li key={`${h.from}${h.down}`} className="flex gap-3">
                    <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-white ${h.down ? DOWN : UP}`}>{h.down ? <ArrowDownRight className="h-4 w-4" aria-hidden="true" /> : <ArrowUpRight className="h-4 w-4" aria-hidden="true" />}</span>
                    <div>
                      <p className="font-semibold">{hillText(h)}{h.hard && <span className={`ml-2 inline-flex items-center gap-1 align-bottom text-sm leading-6 ${AMBER}`}><TriangleAlert className="h-4 w-4" aria-hidden="true" /> Hard on brakes</span>}</p>
                      <p className={`text-sm ${QUIET}`}>{hillPlace(h)}, {Math.round(h.from).toLocaleString('en-US')} miles from {start}</p>
                    </div>
                  </li>
                ))}
              </ul>
              {hills.steep.length > FEW && <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="mt-3 min-h-[44px] text-sm font-semibold text-blue-700 underline dark:text-blue-300">{all ? 'Show fewer' : `Show all ${hills.steep.length} steep parts`}</button>}
            </>
          ) : <p className="mt-4 font-semibold">No long steep hill on this route.</p>}
          <p className={`mt-3 text-sm ${QUIET}`}>Worked out from map heights. Hills shorter than half a mile are not shown. Road signs always win.</p>
        </>
      )}
      {chains.length > 0 && (
        <div className="mt-5">
          <h4 className="mb-2 flex items-center gap-2 font-bold"><Link2 className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" /> Snow chains</h4>
          <ul className="flex flex-col gap-2 text-sm">
            {chains.map((c) => <li key={c.state}><strong>{c.state}:</strong> {c.rule} <Out href={c.href}>State page<span className="sr-only"> for {c.state} chain rules</span></Out></li>)}
          </ul>
        </div>
      )}
      {pages.length > 0 && (
        <div className="mt-5">
          <h4 className="mb-1 font-bold">Road conditions today</h4>
          <p className={`mb-2 text-sm ${QUIET}`}>{chains.length > 0 && "This app cannot see if chains are needed right now. "}Open each state before the truck leaves.</p>
          <ul className="flex flex-wrap gap-2">
            {pages.map((p) => <li key={p.state}><a href={p.href} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">{p.state}<span className="sr-only"> road conditions</span><ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a></li>)}
          </ul>
        </div>
      )}
    </section>
  );
}

const Out = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noreferrer" className="whitespace-nowrap font-semibold text-blue-700 underline dark:text-blue-300">{children}</a>;

function Fact({ icon: Icon, name, value, more }: { icon: LucideIcon; name: string; value: string; more?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
      <dt className={`flex items-center gap-1.5 text-sm ${QUIET}`}><Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> {name}</dt>
      <dd className="text-lg font-bold tabular-nums">{value}</dd>
      {more && <dd className={`text-sm ${QUIET}`}>{more}</dd>}
    </div>
  );
}

const W = 1000;
const H = 200;

/** The height of the road from start to end. Move over it to read any place; the list below has the same steep parts in words. */
function HeightChart({ hills, miles, start }: { hills: RouteHills; miles: number; start: string }) {
  const [spot, setSpot] = useState<number | null>(null);
  const { profile, steep } = hills;
  const last = profile.length - 1;
  const [min, max] = [Math.min(...profile), Math.max(...profile)];
  // A flat route must look flat, so the scale never covers less than 1,000 ft.
  const room = Math.max(1000, max - min);
  const step = [250, 500, 1000, 2000, 5000].find((s) => room / s <= 4) ?? 5000;
  const base = Math.floor(min / step) * step;
  const top = Math.max(base + step * 2, Math.ceil((min + room) / step) * step);
  const x = (mile: number) => (mile / (miles || 1)) * W;
  const y = (feet: number) => H - ((feet - base) / (top - base)) * H;
  const heightAt = (mile: number) => {
    const k = Math.min(last, Math.max(0, (mile / (miles || 1)) * last));
    const i = Math.min(last - 1, Math.floor(k));
    return profile[i] + (profile[i + 1] - profile[i]) * (k - i);
  };
  const line = profile.map((f, i) => `${((i / last) * W).toFixed(1)},${y(f).toFixed(1)}`).join(' ');
  const part = (h: RouteHill) => {
    // At least 4 units wide, so a short hill on a long trip can still be seen.
    const wide = Math.max(h.miles, (4 / W) * miles);
    const inside = profile.map((_, i) => (i / last) * miles).filter((m) => m > h.from && m < h.from + wide);
    return [h.from, ...inside, Math.min(miles, h.from + wide)].map((m) => `${x(m).toFixed(1)},${y(heightAt(m)).toFixed(1)}`).join(' ');
  };
  const lines = Array.from({ length: Math.round((top - base) / step) + 1 }, (_, i) => base + i * step);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setSpot(Math.min(miles, Math.max(0, ((e.clientX - box.left) / box.width) * miles)));
  };
  const near = spot === null ? undefined : steep.find((h) => spot >= h.from - miles * 0.006 && spot <= h.from + h.miles + miles * 0.006);
  const kinds = [{ on: steep.some((h) => h.down), color: DOWN, name: 'Steep down' }, { on: steep.some((h) => !h.down), color: UP, name: 'Steep up' }].filter((k) => k.on);
  return (
    <figure>
      <div className="flex gap-2">
        <div className={`relative my-2 w-16 shrink-0 text-right text-xs tabular-nums ${QUIET}`} aria-hidden="true">
          {lines.map((f) => <span key={f} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${(y(f) / H) * 100}%` }}>{ft(f)}</span>)}
        </div>
        <div className="relative my-2 h-40 flex-1 touch-pan-y sm:h-48" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setSpot(null)} role="img" aria-label={`Height of the road: from ${ft(profile[0])} at ${start} to ${ft(profile[last])} at the end, with ${steep.length} steep part${steep.length === 1 ? '' : 's'}. The list below names them.`}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" fill="none" aria-hidden="true">
            {lines.map((f) => <line key={f} x1={0} x2={W} y1={y(f)} y2={y(f)} vectorEffect="non-scaling-stroke" className="stroke-slate-200 dark:stroke-slate-700" />)}
            <polygon points={`0,${H} ${line} ${W},${H}`} className="fill-slate-200/60 dark:fill-slate-700/50" />
            <polyline points={line} vectorEffect="non-scaling-stroke" strokeWidth={2} strokeLinejoin="round" className="stroke-slate-500 dark:stroke-slate-400" />
            {steep.map((h) => <polyline key={`${h.from}${h.down}`} points={part(h)} vectorEffect="non-scaling-stroke" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" className={h.down ? 'stroke-[#c2410c] dark:stroke-[#e0692a]' : 'stroke-[#2563eb] dark:stroke-[#3b82f6]'} />)}
            {spot !== null && <line x1={x(spot)} x2={x(spot)} y1={0} y2={H} vectorEffect="non-scaling-stroke" className="stroke-slate-500 dark:stroke-slate-300" />}
          </svg>
          {spot !== null && (
            <div className={`pointer-events-none absolute top-0 z-10 w-max max-w-[14rem] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-md dark:border-slate-700 dark:bg-slate-900 ${spot > miles / 2 ? '-translate-x-full' : ''}`} style={{ left: `calc(${(spot / (miles || 1)) * 100}% ${spot > miles / 2 ? '-' : '+'} 8px)` }}>
              <p className="font-bold tabular-nums">{ft(Math.round(heightAt(spot) / 10) * 10)}</p>
              <p className={QUIET}>Mile {Math.round(spot).toLocaleString('en-US')}</p>
              {near && <p>{near.down ? 'Down' : 'Up'} at {near.grade}% for {near.miles} miles</p>}
            </div>
          )}
        </div>
      </div>
      <figcaption className={`mt-1 flex flex-wrap justify-between gap-x-4 gap-y-1 pl-[4.5rem] text-xs ${QUIET}`}>
        <span>Mile 0</span>
        {kinds.length > 0 && <span className="order-last flex w-full gap-4 sm:order-none sm:w-auto">{kinds.map((k) => <span key={k.name} className="flex items-center gap-1.5"><span className={`h-1.5 w-5 rounded-full ${k.color}`} aria-hidden="true" />{k.name}</span>)}</span>}
        <span>{Math.round(miles).toLocaleString('en-US')} miles</span>
      </figcaption>
    </figure>
  );
}
