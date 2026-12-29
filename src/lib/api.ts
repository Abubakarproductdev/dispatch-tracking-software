/**
 * Browser-side helpers for talking to the Dispatch Desk API.
 * Pages use these instead of calling fetch() directly.
 */
import { todayLocal } from '@/lib/carrierReadiness';
import type { LiveRequest, LiveResponse } from '@/types/live';
import type { TripRequest, TripResponse } from '@/types/trip';
import type { FinishResult, StartCall } from '@/lib/calls/server';
import type { CallFields, CallRecord } from '@/types/call';
import type { RouteWeatherResponse, UsageView, WaypointInput } from '@/types/weather';
import type { ActivityEntry, CollectionName, DbRecord, RecordFields } from '@/lib/db';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      (data as { error?: string }).error ?? `The server answered with an error (${response.status}). Try again.`
    );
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
  await request(`/api/records/${collection}/${encodeURIComponent(id)}${query}`, { method: 'DELETE' });
}

export async function fetchActivity(filter: { collection?: CollectionName; recordId?: string; limit?: number } = {}) {
  const params = new URLSearchParams();
  if (filter.collection) params.set('collection', filter.collection);
  if (filter.recordId) params.set('recordId', filter.recordId);
  if (filter.limit) params.set('limit', String(filter.limit));
  const data = await request<{ activity: ActivityEntry[] }>(`/api/activity?${params}`);
  return data.activity;
}

/** The Call Desk "Save to Loads" button, and the form on the Loads page (from: 'loads'). */
export async function saveCallToLoads(draft: unknown, from?: 'loads') {
  return request<{
    load: DbRecord & { id: string };
    updatedExisting: boolean;
    broker: { id: string; name: string; created: boolean } | null;
    carrierName: string;
    truckLabel: string;
  }>('/api/loads/from-call-desk', { method: 'POST', body: JSON.stringify({ draft, from }) });
}

// --- Calls -----------------------------------------------------------------

export const startCall = (input: StartCall) =>
  request<{ call: CallRecord }>('/api/calls', { method: 'POST', body: JSON.stringify(input) }).then((r) => r.call);

export const autosaveCall = (id: string, fields: Partial<CallFields>) =>
  request<{ call: CallRecord }>(`/api/calls/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ fields }) }).then((r) => r.call);

export const finishCall = (id: string, fields: Partial<CallFields>) =>
  request<FinishResult>(`/api/calls/${encodeURIComponent(id)}/finish`, { method: 'POST', body: JSON.stringify({ fields, today: todayLocal() }) });

// --- Weather (Xweather and Tomorrow.io, through this app's server) ------------

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

/** Which weather providers are connected and how much of their limits is used. Keys never reach the browser. */
export const fetchWeatherStatus = () => request<{ usage: UsageView[] }>('/api/weather/status');
/** Is the truck-route service connected? */
export const fetchTripStatus = () => request<{ connected: boolean }>('/api/trip');
/** Times, all ways, tolls, traffic and ice for a load. Takes some seconds. */
export const planTripOnMap = (input: TripRequest) => request<TripResponse>('/api/trip', post(input));
/** Truck routes to the pickup with the traffic of now. */
export const fetchLiveRoute = (input: LiveRequest, signal?: AbortSignal) => request<LiveResponse>('/api/traffic', { ...post(input), signal });
export const checkRouteWeather = (waypoints: WaypointInput[]) => request<RouteWeatherResponse>('/api/weather/route', post({ waypoints }));
