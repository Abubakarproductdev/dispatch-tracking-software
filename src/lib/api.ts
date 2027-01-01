/**
 * Browser-side helpers for talking to the Dispatch Desk API.
 * Pages use these instead of calling fetch() directly.
 */
import type { AiAnswer, AiAsk } from '@/types/ai';
import type { LiveRequest, LiveResponse } from '@/types/live';
import type { TripPlace, TripRequest, TripResponse, TruckKind } from '@/types/trip';
import type { RouteWeatherResponse, UsageView, WaypointInput } from '@/types/weather';
import type { ActivityEntry, CollectionName, DbRecord, RecordFields } from '@/lib/db';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = (data as { error?: string }).error ?? `The server answered with an error (${response.status}). Try again.`;
    throw Object.assign(new Error(message), { status: response.status });
  }
  return data as T;
}

export async function fetchRecords<T extends DbRecord = DbRecord>(collection: CollectionName): Promise<T[]> {
  const data = await request<{ records: T[] }>(`/api/records/${collection}`);
  return data.records;
}

export async function fetchRecord<T extends DbRecord = DbRecord>(collection: CollectionName, id: string): Promise<T> {
  const data = await request<{ record: T }>(`/api/records/${collection}/${encodeURIComponent(id)}`);
  return data.record;
}

export async function saveNewRecord<T extends DbRecord = DbRecord>(
  collection: CollectionName,
  fields: RecordFields,
  reason?: string
): Promise<T> {
  const data = await request<{ record: T }>(`/api/records/${collection}`, {
    method: 'POST',
    body: JSON.stringify({ fields, reason }),
  });
  return data.record;
}

export async function saveChanges<T extends DbRecord = DbRecord>(
  collection: CollectionName,
  id: string,
  fields: RecordFields,
  reason?: string
): Promise<T> {
  const data = await request<{ record: T }>(`/api/records/${collection}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ fields, reason }),
  });
  return data.record;
}

export async function removeRecord(collection: CollectionName, id: string, reason?: string): Promise<void> {
  const query = reason ? `?reason=${encodeURIComponent(reason)}` : '';
  try {
    await request(`/api/records/${collection}/${encodeURIComponent(id)}${query}`, { method: 'DELETE' });
  } catch (e) {
    // Already gone, for example deleted in another window.
    if ((e as { status?: number }).status !== 404) throw e;
  }
}

export async function fetchActivity(filter: { collection?: CollectionName; recordId?: string; limit?: number } = {}) {
  const params = new URLSearchParams();
  if (filter.collection) params.set('collection', filter.collection);
  if (filter.recordId) params.set('recordId', filter.recordId);
  if (filter.limit) params.set('limit', String(filter.limit));
  const data = await request<{ activity: ActivityEntry[] }>(`/api/activity?${params}`);
  return data.activity;
}

// --- Weather (Xweather and Tomorrow.io, through this app's server) ------------

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

/** Which weather providers are connected and how much of their limits is used. Keys never reach the browser. */
export const fetchWeatherStatus = () => request<{ usage: UsageView[] }>('/api/weather/status');
/** Is the truck-route service connected? */
export const fetchTripStatus = () => request<{ connected: boolean }>('/api/trip');
/** Times, all ways, tolls, traffic and ice for a load. Takes some seconds. */
export const planTripOnMap = (input: TripRequest) => request<TripResponse>('/api/trip', post(input));
/** One question to the AI about all three filters. The key and the model are only known to the server. */
export const askAi = (ask: AiAsk) => request<{ answer: AiAnswer }>('/api/ai', post(ask)).then((r) => r.answer);
/** Where is this place? null = the map does not know it. */
export const findPlace = (text: string) => request<{ place: TripPlace | null }>(`/api/place?q=${encodeURIComponent(text)}`).then((r) => r.place);
/** Truck miles and driving minutes between two places. */
export const fetchMiles = (from: string, to: string, kind: TruckKind) => request<{ miles: number; minutes: number; from: TripPlace; to: TripPlace }>('/api/miles', post({ from, to, kind }));
/** Truck routes to the pickup with the traffic of now. */
export const fetchLiveRoute = (input: LiveRequest, signal?: AbortSignal) => request<LiveResponse>('/api/traffic', { ...post(input), signal });
export const checkRouteWeather = (waypoints: WaypointInput[]) => request<RouteWeatherResponse>('/api/weather/route', post({ waypoints }));
