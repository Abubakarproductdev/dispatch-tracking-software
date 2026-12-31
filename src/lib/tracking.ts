import type { LoadFields, TrackingUpdate } from '@/types/loadRecord';

/** The newest thing the driver told, or null. */
export function lastUpdate(load: Pick<LoadFields, 'tracking'>): TrackingUpdate | null {
  return load.tracking?.updates?.at(-1) ?? null;
}
