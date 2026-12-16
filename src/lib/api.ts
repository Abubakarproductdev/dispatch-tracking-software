/**
 * Browser-side helpers for talking to the Dispatch Desk API.
 * Pages use these instead of calling fetch() directly.
 */
import { todayLocal } from '@/lib/carrierReadiness';
import type { FinishResult, StartCall } from '@/lib/calls/server';
import type { CallFields, CallRecord } from '@/types/call';
import type { LatLon, PlanRequest, PlanResponse, PointWeather, RoadsResponse } from '@/types/route';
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

// --- Route map --------------------------------------------------------------

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

/** Which map services have a key. The keys themselves never come to the browser. */
export const fetchRouteStatus = () => request<{ truckRouting: boolean; states: string[] }>('/api/route/status');
export const planRoute = (body: PlanRequest) => request<PlanResponse>('/api/route/plan', post(body));
export const fetchRouteWeather = async (points: { lat: number; lon: number; at: number }[]) =>
  (await request<{ weather: (PointWeather | null)[] }>('/api/route/weather', post({ points }))).weather;
export const fetchRoads = (body: { line: LatLon[]; states: string[]; isRoute: boolean }) => request<RoadsResponse>('/api/route/roads', post(body));
export const fetchTruckStopsNear = async ([lat, lon]: LatLon) =>
  (await request<{ stops: { name: string; address: string; miles: number; at: LatLon }[] }>(`/api/route/plan?lat=${lat}&lon=${lon}`)).stops;
