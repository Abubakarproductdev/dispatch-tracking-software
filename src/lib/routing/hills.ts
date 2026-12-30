/** Climbs, drops and steep parts of a route, worked out from HERE's road heights. Pure. */
import type { LatLon, RouteHill, RouteHills } from '@/types/trip';
import { lineMiles } from './geo';

const FEET = 3.28084;
/**
 * HERE measures from a smooth model of the earth, which in the 48 states lies about 85 ft above
 * sea level (26 to 118 ft). With this the shown height is right to about 60 ft. Climbs, drops and
 * grades are differences, so they do not depend on it.
 */
const SEA_LEVEL_FT = 85;
/** Miles between two heights that are compared. */
const STEP = 0.1;
/** A grade is measured over this many miles, so one bad height cannot make a hill. */
const WINDOW = 0.5;
/** Steep for a loaded truck: 4% for a mile, or 6% for half a mile. */
const STEEP = 4;
const LONG = 1;
const VERY_STEEP = 6;
const SHORT = 0.5;
/** Ups and downs smaller than this are noise. */
const WAVE_FT = 30;
const CHART_POINTS = 160;

const round = (n: number, digits = 0) => Math.round(n * 10 ** digits) / 10 ** digits;

/** All climbing and all dropping, in feet, without the small waves. */
export function climbs(heights: number[]): { up: number; down: number } {
  let [up, down, turn, high, low, way] = [0, 0, heights[0], heights[0], heights[0], 0];
  for (const h of heights) {
    high = Math.max(high, h);
    low = Math.min(low, h);
    if (way >= 0 && high - h >= WAVE_FT) {
      up += high - turn;
      [turn, low, high, way] = [high, h, h, -1];
    } else if (way <= 0 && h - low >= WAVE_FT) {
      down += turn - low;
      [turn, high, low, way] = [low, h, h, 1];
    }
  }
  const last = heights[heights.length - 1] - turn;
  return { up: Math.round(up + Math.max(0, last)), down: Math.round(down + Math.max(0, -last)) };
}

/** Parts that stay steep, as [from, to, direction] in steps. */
function steepParts(heights: number[], step: number, limit: number, longEnough: number): [number, number, number][] {
  const last = heights.length - 1;
  const wide = Math.max(1, Math.round(WINDOW / step));
  const grade = heights.slice(0, -1).map((_, i) => {
    const b = Math.min(last, Math.max(0, i - Math.floor(wide / 2)) + wide);
    const a = Math.max(0, b - wide);
    return ((heights[b] - heights[a]) / ((b - a) * step * 5280)) * 100;
  });
  const parts: [number, number, number][] = [];
  for (let i = 0; i < last; i++) {
    if (Math.abs(grade[i]) < limit) continue;
    const way = Math.sign(grade[i]);
    const from = i;
    while (i < last && grade[i] * way >= limit) i++;
    const before = parts.at(-1);
    // One hill with a short flat bit in it is still one hill for the brakes.
    if (before && before[2] === way && (from - before[1]) * step <= WINDOW + step / 2) before[1] = i;
    else parts.push([from, i, way]);
    i--;
  }
  return parts.filter(([a, b]) => (b - a) * step >= longEnough - step / 2);
}

/** null = HERE gave no heights for this route. */
export function readHills(points: LatLon[], meters: number[] | null, miles: number, roadAt: (index: number) => string): RouteHills | null {
  if (!meters || meters.length !== points.length || points.length < 2) return null;
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + lineMiles(points[i - 1], points[i]));
  const total = at[at.length - 1];
  if (total < STEP) return null;
  const count = Math.round(total / STEP);
  const step = total / count;
  const index: number[] = [];
  const heights = Array.from({ length: count + 1 }, (_, k) => {
    const x = k * step;
    let i = index[k - 1] ?? 0;
    while (i < points.length - 2 && at[i + 1] < x) i++;
    index.push(i);
    const part = at[i + 1] > at[i] ? Math.min(1, Math.max(0, (x - at[i]) / (at[i + 1] - at[i]))) : 0;
    return (meters[i] + (meters[i + 1] - meters[i]) * part) * FEET + SEA_LEVEL_FT;
  });
  const scale = miles / total;

  const long = steepParts(heights, step, STEEP, LONG);
  const short = steepParts(heights, step, VERY_STEEP, SHORT).filter(([a, b]) => !long.some(([c, d]) => a < d && b > c));
  const steep = [...long, ...short].sort((a, b) => a[0] - b[0]).map(([a, b, way]): RouteHill => {
    const length = (b - a) * step;
    const mile = Math.min(b - a, Math.max(1, Math.round(1 / step)));
    let worst = 0;
    for (let i = a; i + mile <= b; i++) worst = Math.max(worst, (Math.abs(heights[i + mile] - heights[i]) / (mile * step * 5280)) * 100);
    const feet = Math.abs(heights[b] - heights[a]);
    const grade = (feet / (length * 5280)) * 100;
    const down = way < 0;
    return {
      down, from: round(a * step * scale, 1), miles: round(length, 1), grade: round(grade, 1), steepest: round(Math.max(worst, grade), 1), feet: Math.round(feet / 10) * 10,
      hard: down && (worst >= VERY_STEEP || (grade >= 5 && length >= 3)),
      where: roadAt(index[Math.round((a + b) / 2)]), near: '', at: points[index[a]].map((n) => round(n, 4)) as LatLon,
    };
  });
  const top = heights.indexOf(Math.max(...heights));
  const shown = Math.min(CHART_POINTS, heights.length);
  return {
    ...climbs(heights), highest: Math.round(heights[top] / 100) * 100, highestMile: round(top * step * scale), highestNear: '', highestAt: points[index[top]].map((n) => round(n, 4)) as LatLon,
    profile: Array.from({ length: shown }, (_, i) => Math.round(heights[Math.round((i * (heights.length - 1)) / (shown - 1))])),
    steep,
  };
}

const feet = (n: number) => `${n.toLocaleString('en-US')} ft`;
/** "I-70 near Vail, CO" */
export function hillPlace({ where, near }: Pick<RouteHill, 'where' | 'near'>): string {
  if (!where || !near) return where || (near && `Near ${near}`);
  // The state is only said once.
  const state = near.match(/, [A-Z]{2}$/)?.[0];
  return state && where.endsWith(state) ? `${where.slice(0, -state.length)} near ${near}` : `${where}, near ${near}`;
}
/** "5.9 miles down at 5.6% (6.1% at its steepest), drops 1,740 ft" */
export const hillText = (h: RouteHill) =>
  `${h.miles} mile${h.miles === 1 ? '' : 's'} ${h.down ? 'down' : 'up'} at ${h.grade}%${h.steepest - h.grade >= 0.3 ? ` (${h.steepest}% at its steepest)` : ''}, ${h.down ? 'drops' : 'climbs'} ${feet(h.feet)}`;
/** The steepest downhill, or null. */
export const worstDown = (hills: RouteHills | null | undefined): RouteHill | null =>
  hills?.steep.filter((h) => h.down).sort((a, b) => b.steepest - a.steepest)[0] ?? null;
