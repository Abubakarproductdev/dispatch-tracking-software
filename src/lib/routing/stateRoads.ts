/** Official state road information: a link for every state, and live data where the state gives out a free key. */
import type { LatLon, RoadEvent } from '@/types/route';
import { decodeGoogle, milesToLine } from './geo';

/** Official road-condition sites of the lower 48 states and Alaska. */
export const ROAD_SITES: Record<string, string> = {
  AL: 'https://algotraffic.com', AK: 'https://511.alaska.gov', AZ: 'https://www.az511.gov', AR: 'https://www.idrivearkansas.com', CA: 'https://quickmap.dot.ca.gov',
  CO: 'https://www.cotrip.org', CT: 'https://ctroads.org', DE: 'https://deldot.gov/map', FL: 'https://fl511.com', GA: 'https://511ga.org', ID: 'https://511.idaho.gov',
  IL: 'https://www.gettingaroundillinois.com', IN: 'https://511in.org', IA: 'https://www.511ia.org', KS: 'https://www.kandrive.gov', KY: 'https://goky.ky.gov',
  LA: 'https://www.511la.org', ME: 'https://newengland511.org', MD: 'https://chart.maryland.gov', MA: 'https://mass511.com', MI: 'https://mdotjboss.state.mi.us/MiDrive/map',
  MN: 'https://511mn.org', MS: 'https://www.mdottraffic.com', MO: 'https://traveler.modot.org', MT: 'https://www.511mt.net', NE: 'https://www.511.nebraska.gov',
  NV: 'https://www.nvroads.com', NH: 'https://newengland511.org', NJ: 'https://511nj.org', NM: 'https://nmroads.com', NY: 'https://511ny.org', NC: 'https://drivenc.gov',
  ND: 'https://travel.dot.nd.gov', OH: 'https://www.ohgo.com', OK: 'https://oktraffic.org', OR: 'https://tripcheck.com', PA: 'https://www.511pa.com',
  RI: 'https://www.dot.ri.gov/travel', SC: 'https://www.511sc.org', SD: 'https://www.sd511.org', TN: 'https://smartway.tn.gov', TX: 'https://drivetexas.org',
  UT: 'https://www.udottraffic.utah.gov', VT: 'https://newengland511.org', VA: 'https://511.vdot.virginia.gov', WA: 'https://wsdot.com/travel/real-time',
  WV: 'https://www.wv511.org', WI: 'https://511wi.gov', WY: 'https://www.wyoroad.info',
};

/** States whose 511 site gives out free developer keys on the same system. */
const FEEDS: Record<string, { host: string; name: string; winter?: string }> = {
  AZ: { host: 'az511.com', name: 'Arizona 511' },
  NV: { host: 'www.nvroads.com', name: 'Nevada 511', winter: 'v2' },
  ID: { host: '511.idaho.gov', name: 'Idaho 511', winter: 'v3' },
  AK: { host: '511.alaska.gov', name: 'Alaska 511', winter: 'v2' },
  NC: { host: 'www.drivenc.gov', name: 'North Carolina DriveNC' },
  GA: { host: '511ga.org', name: 'Georgia 511' },
  FL: { host: 'fl511.com', name: 'Florida 511' },
  LA: { host: '511la.org', name: 'Louisiana 511' },
  ME: { host: 'newengland511.org', name: 'New England 511', winter: 'v2' },
  NH: { host: 'newengland511.org', name: 'New England 511', winter: 'v2' },
  VT: { host: 'newengland511.org', name: 'New England 511', winter: 'v2' },
  CT: { host: 'ctroads.org', name: 'Connecticut CTroads' },
  PA: { host: '511pa.com', name: 'Pennsylvania 511', winter: 'v2' },
};

const keyFor = (state: string) => process.env[`ROAD511_KEY_${state}`]?.trim() || null;

/** States with live official road data switched on. */
export const connectedStates = (): string[] => Object.keys(FEEDS).filter((s) => keyFor(s));

interface RawEvent {
  ID?: number | string;
  RoadwayName?: string;
  Description?: string;
  LastUpdated?: number;
  Latitude?: number;
  Longitude?: number;
  EventType?: string;
  IsFullClosure?: boolean;
}
interface RawWinter {
  Id?: number | string;
  LocationDescription?: string;
  RoadwayName?: string;
  'Overall Status'?: string;
  'Weather Conditions'?: string[] | string;
  'Special Conditions'?: string[] | string;
  EncodedPolyline?: string | string[];
  LastUpdated?: number;
}

const words = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join(', ') : (v ?? ''));
const unix = (v: number | undefined) => (v ? new Date(v * 1000).toISOString() : null);

export function readEvents(raw: RawEvent[], source: string, line: LatLon[], within: number): RoadEvent[] {
  return raw.flatMap((e) => {
    if (typeof e.Latitude !== 'number' || typeof e.Longitude !== 'number') return [];
    const at: LatLon = [e.Latitude, e.Longitude];
    if (milesToLine(at, line) > within) return [];
    const kind: RoadEvent['kind'] = e.IsFullClosure || e.EventType === 'closures' ? 'closure' : e.EventType === 'roadwork' ? 'roadwork' : 'incident';
    return [{ id: `${source}-${e.ID}`, source, kind, road: e.RoadwayName ?? '', text: e.Description ?? 'No description', at, fullClosure: Boolean(e.IsFullClosure), updatedAt: unix(e.LastUpdated) }];
  });
}

/** Winter road reports near the route, without the roads reported as clear. */
export function readWinter(raw: RawWinter[], source: string, line: LatLon[], within: number): RoadEvent[] {
  return raw.flatMap((r) => {
    const status = r['Overall Status'] ?? '';
    const detail = [words(r['Weather Conditions']), words(r['Special Conditions'])].filter(Boolean).join('; ');
    if (/^(dry|good|clear|no report|bare)/i.test(status.trim()) && !detail) return [];
    const points = (Array.isArray(r.EncodedPolyline) ? r.EncodedPolyline : r.EncodedPolyline ? [r.EncodedPolyline] : []).flatMap((p) => decodeGoogle(p));
    const at = points.find((p) => milesToLine(p, line) <= within);
    if (!at) return [];
    return [
      {
        id: `${source}-winter-${r.Id}`,
        source,
        kind: 'winter',
        road: r.RoadwayName ?? '',
        text: [status, detail, r.LocationDescription].filter(Boolean).join(' · '),
        at,
        fullClosure: /closed/i.test(status),
        updatedAt: unix(r.LastUpdated),
      } satisfies RoadEvent,
    ];
  });
}

async function get<T>(url: string): Promise<T[]> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(String(response.status));
  const body: unknown = await response.json();
  return Array.isArray(body) ? (body as T[]) : [];
}

/** Official events for one state, or null when no key is set. */
export async function fetchStateRoads(state: string, line: LatLon[], within: number): Promise<{ name: string; events: RoadEvent[] } | null> {
  const feed = FEEDS[state];
  const key = keyFor(state);
  if (!feed || !key) return null;
  const q = `key=${encodeURIComponent(key)}&format=json`;
  const [events, winter] = await Promise.all([
    get<RawEvent>(`https://${feed.host}/api/v2/get/event?${q}`),
    feed.winter ? get<RawWinter>(`https://${feed.host}/api/${feed.winter}/get/winterroads?${q}`).catch(() => []) : Promise.resolve([]),
  ]);
  return { name: feed.name, events: [...readEvents(events, feed.name, line, within), ...readWinter(winter, feed.name, line, within)] };
}
