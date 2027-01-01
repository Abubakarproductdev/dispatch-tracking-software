/** Collects what the AI may know about a load: towns, numbers and the app's own answers. Nothing private. Pure. */
import { zonedToUtc } from '@/lib/booking';
import type { FilterInput, FilterResult } from '@/lib/filters/types';
import { profitOf } from '@/lib/filters/profit';
import { tripTime } from '@/lib/filters/fit';
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import { firstPickup, lastDelivery, milesOf, routeOf, stopTime } from '@/lib/loads';
import { HUBS, codeOf, nearbyHubs, straightMiles } from '@/lib/places';
import { areaOf, usualMarket } from '@/lib/knowledge';
import { spell } from '@/lib/routing/trip';
import { kindOf } from '@/lib/routing/trucks';
import type { AiAsk, AiPlace } from '@/types/ai';
import type { LoadStop } from '@/types/load';
import { scrub } from './scrub';

const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The big US holidays, when the cities are quiet. */
function isHoliday(at: number, timeZone: string): boolean {
  const [m, d, y] = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).format(at).split('/').map(Number);
  const week = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return (d === 1 && m === 1) || (d === 4 && m === 7) || (d === 25 && m === 12) || (m === 5 && week === 1 && d > 24) || (m === 9 && week === 1 && d < 8) || (m === 11 && week === 4 && d > 21 && d < 29);
}

/** "Monday at 5 PM", and whether the big cities are in rush hour then. */
export function arrival(at: number, timeZone: string): { text: string; rush: boolean } | null {
  if (!timeZone) return null;
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', hour: 'numeric', hourCycle: 'h23' }).formatToParts(at);
  const day = parts.find((p) => p.type === 'weekday')!.value;
  const hour = Number(parts.find((p) => p.type === 'hour')!.value) % 24;
  const work = DAY.indexOf(day) > 0 && DAY.indexOf(day) < 6 && !isHoliday(at, timeZone);
  return { text: `${day} at ${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`, rush: work && ((hour >= 6 && hour < 10) || (hour >= 15 && hour < 19)) };
}

/** Is there enough to ask about? Without both towns the AI could only guess. */
export const canAsk = (input: Pick<FilterInput, 'load'>): boolean => Boolean(codeOf(firstPickup(input.load)?.state ?? '') && codeOf(lastDelivery(input.load)?.state ?? ''));

export function askOf(input: FilterInput, rules: FilterResult[]): AiAsk {
  const { load, truck, carrier, driver, now } = input;
  // Names typed anywhere on the load never leave the app.
  const names = [load.brokerName, load.carrierName, load.call.broker.companyName, load.call.broker.contactName, carrier?.companyName, carrier?.ownerName, driver?.name].filter((x): x is string => typeof x === 'string' && x.trim().length > 2);
  const clean = (text: string) => scrub(text, names);
  const place = (s: LoadStop | undefined): AiPlace | null => areaOf(load, s);
  const [first, last] = [firstPickup(load), lastDelivery(load)];
  const equipment = truck?.equipment ?? load.call.loadBasics.equipmentRequired;
  const known: AiAsk['known'] = [];
  const say = (from: AiAsk['known'][number]['from'], text: string, heavy = false) => known.push({ text: clean(text), from, ...(heavy ? { heavy: true } : {}) });

  // The load
  if (equipment) say('you', `Truck: ${EQUIPMENT_LABELS[equipment]}${truck?.lengthFeet ? `, ${truck.lengthFeet} ft` : ''}`);
  if (load.call.freight.totalWeightLbs !== null) say('you', `Cargo weight: ${load.call.freight.totalWeightLbs.toLocaleString('en-US')} lbs`);
  if (load.call.loadBasics.hazmat === 'yes') say('you', 'The load is hazmat');
  const miles = milesOf(load);
  if (miles.loaded !== null) say('app', `Loaded miles: ${miles.loaded.toLocaleString('en-US')}${miles.empty === null ? '. The empty miles are unknown' : `, empty miles to the pickup: ${miles.empty.toLocaleString('en-US')}`}`);

  // The money
  const p = profitOf(load, carrier, truck);
  if (p.rate !== null) say('you', `The broker pays ${usd(p.rate)}${p.realRate !== null ? `, that is $${p.realRate.toFixed(2)} a mile with the empty miles` : p.loadedRate !== null ? `, that is $${p.loadedRate.toFixed(2)} a loaded mile` : ''}`);
  else say('app', 'The rate is unknown');
  if (carrier?.costPerMile) say('you', `The truck costs $${carrier.costPerMile.perMile.toFixed(2)} a mile to run`);
  if (p.total !== null) say('app', `Profit: ${p.total < 0 ? `a loss of ${usd(-p.total)}` : usd(p.total)}. Break-even rate: ${usd(p.breakEven!)}. It counts ${p.costs.map((c) => c.label.toLowerCase()).join(', ')}${p.notCounted.length ? `. Not counted, because unknown: ${p.notCounted.join(', ')}` : ''}`);
  const floor = driver?.preferences.minRatePerMile;
  if (floor) say('you', `The driver wants at least $${floor.toFixed(2)} a mile`);

  // The road
  const found = routeOf(load);
  const facts = found?.route.facts;
  const trip = found?.timed ? load.plan?.trip : null;
  if (facts) {
    say('route', `Best truck way: ${found!.route.name}, ${spell(facts.driveMinutes)} of driving${facts.delayMinutes >= 5 ? `, ${spell(facts.delayMinutes)} of it is traffic` : ''}`);
    say('route', facts.tollHigh === null ? 'The toll price of this way is unknown' : facts.tollHigh === 0 ? 'No tolls on this way' : `Tolls on this way: ${usd(facts.tollHigh)}`);
    const free = load.plan!.routes.find((r) => r.facts?.tollHigh === 0 && r.id !== found!.route.id);
    if (facts.tollHigh && free?.miles) say('route', `Another way has no tolls: ${free.miles.toLocaleString('en-US')} miles, ${spell(free.facts!.driveMinutes)} of driving`);
    if (facts.icyMiles) say('route', `Ice or snow is expected on ${Math.round(facts.icyMiles)} miles of this way`, true);
    for (const t of facts.limits.slice(0, 3)) say('route', `Truck limit on this way: ${t}`, true);
    for (const t of facts.trouble.slice(0, 4)) say('route', `${t.level === 'red' ? 'Danger' : 'Trouble'} on this way: ${t.text}`, t.level === 'red');
    if (facts.hills) {
      say('route', `Climbing: ${facts.hills.up.toLocaleString('en-US')} ft in all. Highest point ${facts.hills.highest.toLocaleString('en-US')} ft${facts.hills.highestNear ? ` near ${facts.hills.highestNear}` : ''}`);
      for (const h of facts.hills.steep.filter((x) => x.hard).slice(0, 3)) say('route', `Hard downhill: ${h.grade}% for ${h.miles} miles on ${h.where}${h.near ? ` near ${h.near}` : ''}`);
    }
  } else say('app', 'The route is not worked out yet, so tolls, traffic, hills and road limits are unknown');
  if (first?.date) say('you', `The pickup is open ${stopTime(first)}`);
  if (last?.date) say('you', `The delivery is open ${stopTime(last)}`);
  const time = tripTime(load);
  const dropOpens = last?.date && last.timeZone && last.startTime ? zonedToUtc(last.date, last.startTime, last.timeZone) : 0;
  const waits = time.deliveredAt !== null ? Math.round((dropOpens - time.deliveredAt) / 60_000) : 0;
  if (waits >= 120) say('app', `The truck is early and waits ${spell(waits)} until the delivery opens`);
  if (time.totalMinutes !== null) say('app', `Time until unloaded, with legal rests: ${spell(time.totalMinutes)}${time.source === 'estimate' ? ' (estimate at 50 mph)' : ''}`);
  if (trip) {
    // A truck that is early waits until the pickup opens.
    const opens = first?.date && first.timeZone && first.startTime ? zonedToUtc(first.date, first.startTime, first.timeZone) : 0;
    const there = arrival(Math.max(trip.pickupArriveAt, opens), first?.timeZone ?? '');
    const end = arrival(facts!.arriveAt, last?.timeZone ?? '');
    if (there && miles.empty !== null) say('route', `The truck is at the pickup on ${there.text}${there.rush ? ', in rush hour' : ''}`);
    if (end) say('route', `The truck reaches the delivery on ${end.text}${end.rush ? ', in rush hour' : ''}`);
  }

  // After the delivery
  const to = place(last);
  if (to?.at) {
    const hubs = nearbyHubs({ lat: to.at[0], lon: to.at[1] }, 300, 5);
    // A weak market costs money after this load: what it takes to leave it empty.
    const weak = usualMarket(to.state)?.level === 'hard';
    const exit = weak ? HUBS.map((h) => ({ ...h, miles: Math.round(straightMiles({ lat: to.at![0], lon: to.at![1] }, h)) })).filter((h) => usualMarket(h.state)?.level !== 'hard').sort((a, b) => a.miles - b.miles)[0] : null;
    if (exit) {
      const cost = carrier?.costPerMile ? Math.round((exit.miles * 1.2 * carrier.costPerMile.perMile) / 10) * 10 : null;
      say('app', `If no good load comes out of ${to.city || to.state}, the nearest freight city in a better state is ${exit.city}, ${exit.state}, ${exit.miles} straight-line miles away${cost === null ? '' : `. Driving there empty costs about ${usd(cost)}${p.total !== null && p.total > 0 ? cost > p.total ? `, more than the whole profit of this load (${usd(p.total)})` : `, out of a profit of ${usd(p.total)}` : ''}`}`, cost !== null && p.total !== null && p.total > 0 && cost > p.total);
    }
    for (const h of hubs) say('app', `Freight city near the delivery: ${h.city}, ${h.state}, ${h.miles} straight-line miles away. ${usualMarket(h.state)?.why ?? ''}`, weak && h.state === to.state);
  }
  const date = first?.date ? Number(first.date.slice(5, 7)) : 0;
  const part = (id: FilterResult['id']) => {
    const r = rules.find((x) => x.id === id);
    return { verdict: r?.verdict ?? 'unknown', checks: (r?.checks ?? []).map((c) => ({ verdict: c.verdict, text: clean(`${c.question} ${c.answer}`) })) };
  };
  return {
    from: place(first), to, between: load.call.stops.filter((s) => s !== first && s !== last).map(place).filter((x): x is AiPlace => x !== null),
    equipment, kind: kindOf(equipment), month: date >= 1 && date <= 12 ? date : new Date(now).getMonth() + 1, known,
    way: facts ? { line: facts.line, states: facts.states ?? [], ...(facts.stateMiles ? { stateMiles: facts.stateMiles } : {}) } : null,
    rules: { fit: part('fit'), profit: part('profit'), market: part('market') },
  };
}

/** The same question always has the same key. The AI answer on the load only counts while its key fits. */
export function keyOf(ask: AiAsk): string {
  const text = JSON.stringify(ask);
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}
