/** Small map maths, and the encoding HERE uses for route lines ("flexible polyline"). */
import type { LatLon } from '@/types/route';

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

export function encodeFlex(points: LatLon[], precision = 5): string {
  const factor = 10 ** precision;
  let out = '';
  const unsigned = (v: number) => {
    while (v > 0x1f) {
      out += ALPHABET[(v % 32) | 0x20];
      v = Math.floor(v / 32);
    }
    out += ALPHABET[v];
  };
  const signed = (v: number) => unsigned(v < 0 ? -v * 2 - 1 : v * 2);
  unsigned(1);
  unsigned(precision);
  let lastLat = 0;
  let lastLon = 0;
  for (const [a, b] of points) {
    const lat = Math.round(a * factor);
    const lon = Math.round(b * factor);
    signed(lat - lastLat);
    signed(lon - lastLon);
    lastLat = lat;
    lastLon = lon;
  }
  return out;
}

/** Google's polyline encoding, used by state 511 winter-road feeds. */
export function decodeGoogle(text: string): LatLon[] {
  const out: LatLon[] = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = text.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && i < text.length);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < text.length) {
    lat += next();
    lon += next();
    out.push([lat / 1e5, lon / 1e5]);
  }
  return out;
}

const RAD = Math.PI / 180;

/** Straight-line miles between two points. */
export function milesBetween(a: LatLon, b: LatLon): number {
  const x = Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(x)));
}

/** Shortest miles from a point to the route line. */
export function milesToLine(p: LatLon, line: LatLon[]): number {
  if (line.length === 0) return Infinity;
  if (line.length === 1) return milesBetween(p, line[0]);
  const k = Math.cos(p[0] * RAD);
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const ax = (line[i - 1][1] - p[1]) * k;
    const ay = line[i - 1][0] - p[0];
    const dx = (line[i][1] - p[1]) * k - ax;
    const dy = line[i][0] - p[0] - ay;
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    best = Math.min(best, (ax + t * dx) ** 2 + (ay + t * dy) ** 2);
  }
  return Math.sqrt(best) * 69.05;
}

/** Fewer points for long lines (keeps the first and the last). */
export function thin(points: LatLon[], max: number): LatLon[] {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]);
}

/** Splits a line into pieces no longer than `maxMiles`. */
export function splitLine(points: LatLon[], maxMiles: number): LatLon[][] {
  const out: LatLon[][] = [];
  let piece: LatLon[] = points.slice(0, 1);
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const step = milesBetween(points[i - 1], points[i]);
    if (length + step > maxMiles && piece.length > 1) {
      out.push(piece);
      piece = [points[i - 1]];
      length = 0;
    }
    piece.push(points[i]);
    length += step;
  }
  if (piece.length > 1) out.push(piece);
  return out;
}

/** Evenly spaced points along a timed line, about one every `everyMinutes` of driving. */
export function sampleByTime(points: LatLon[], minutes: number[], everyMinutes: number, max: number): { at: LatLon; driveMinute: number }[] {
  if (points.length === 0) return [];
  const total = minutes[minutes.length - 1] ?? 0;
  const count = Math.max(2, Math.min(max, Math.round(total / everyMinutes) + 1));
  return Array.from({ length: count }, (_, i) => {
    const want = (total * i) / (count - 1);
    let index = minutes.findIndex((m) => m >= want - 1e-6);
    if (index < 0) index = points.length - 1;
    return { at: points[index], driveMinute: want };
  });
}
