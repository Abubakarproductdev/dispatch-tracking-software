/** Small map maths, and the encoding HERE uses for route lines ("flexible polyline"). */
import type { LatLon } from '@/types/trip';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Decodes a HERE flexible polyline (https://github.com/heremaps/flexible-polyline). meters = heights, or null when the line has none. */
export function decodeFlex3(text: string): { line: LatLon[]; meters: number[] | null } {
  let i = 0;
  const unsigned = () => {
    let result = 0;
    let shift = 1; // multiplication instead of bit shifts: values can pass 32 bits
    for (;;) {
      const value = ALPHABET.indexOf(text[i++]);
      if (value < 0) throw new Error('The route line could not be read.');
      result += (value & 0x1f) * shift;
      if ((value & 0x20) === 0) return result;
      shift *= 32;
    }
  };
  const signed = () => {
    const v = unsigned();
    return v % 2 ? -(v + 1) / 2 : v / 2;
  };
  if (unsigned() !== 1) throw new Error('Unknown route line version.');
  const header = unsigned();
  const factor = 10 ** (header & 15);
  const third = (header >> 4) & 7;
  const thirdFactor = 10 ** ((header >> 7) & 15);
  const out: LatLon[] = [];
  const meters: number[] = [];
  let height = 0;
  let lat = 0;
  let lon = 0;
  while (i < text.length) {
    lat += signed();
    lon += signed();
    if (third) meters.push((height += signed()) / thirdFactor);
    out.push([lat / factor, lon / factor]);
  }
  // 1 to 3 are kinds of height.
  return { line: out, meters: third >= 1 && third <= 3 ? meters : null };
}

export const decodeFlex = (text: string): LatLon[] => decodeFlex3(text).line;

/** The same encoding the other way, to ask for traffic along a line. */
export function encodeFlex(points: LatLon[]): string {
  const unsigned = (v: number): string => (v > 31 ? ALPHABET[(v % 32) + 32] + unsigned(Math.floor(v / 32)) : ALPHABET[v]);
  const signed = (v: number) => unsigned(v < 0 ? -v * 2 - 1 : v * 2);
  let [lat, lon] = [0, 0];
  return unsigned(1) + unsigned(5) + points.map(([a, b]) => {
    const [y, x] = [Math.round(a * 1e5), Math.round(b * 1e5)];
    const text = signed(y - lat) + signed(x - lon);
    [lat, lon] = [y, x];
    return text;
  }).join('');
}

const RAD = Math.PI / 180;

/** Straight-line miles between two points. */
export function lineMiles(a: LatLon, b: LatLon): number {
  const x = Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(x)));
}

/** Miles from a point to the nearest part of a line, and the index of that part. */
export function milesToLine(p: LatLon, line: LatLon[]): { miles: number; index: number } {
  const kx = 69.17 * Math.cos(p[0] * RAD);
  const ky = 69.0;
  let best = Infinity;
  let index = 0;
  for (let i = 0; i < line.length; i++) {
    const [ax, ay] = [(line[i][1] - p[1]) * kx, (line[i][0] - p[0]) * ky];
    const next = line[Math.min(i + 1, line.length - 1)];
    const [dx, dy] = [(next[1] - line[i][1]) * kx, (next[0] - line[i][0]) * ky];
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < best) [best, index] = [d, i];
  }
  return { miles: best, index };
}

/** Fewer points for long lines (keeps the first and the last). */
export function thin(points: LatLon[], max: number): LatLon[] {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]);
}

/** Evenly spaced points along a timed line. Always the first and the last. */
export function sampleByTime(points: LatLon[], minutes: number[], count: number): { at: LatLon; minute: number }[] {
  if (!points.length) return [];
  const total = minutes[minutes.length - 1] ?? 0;
  const n = Math.max(2, count);
  return Array.from({ length: n }, (_, i) => {
    const minute = (total * i) / (n - 1);
    const index = i === n - 1 ? points.length - 1 : Math.max(0, minutes.findIndex((m) => m >= minute - 1e-6));
    return { at: points[index], minute };
  });
}
