/** Small map maths, and the encoding HERE uses for route lines ("flexible polyline"). */
import type { LatLon } from '@/types/trip';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Decodes a HERE flexible polyline (https://github.com/heremaps/flexible-polyline). A third value (height) is dropped. */
export function decodeFlex(text: string): LatLon[] {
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
  const out: LatLon[] = [];
  let lat = 0;
  let lon = 0;
  while (i < text.length) {
    lat += signed();
    lon += signed();
    if (third) signed();
    out.push([lat / factor, lon / factor]);
  }
  return out;
}

const RAD = Math.PI / 180;

/** Straight-line miles between two points. */
export function lineMiles(a: LatLon, b: LatLon): number {
  const x = Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(x)));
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
