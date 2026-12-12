'use client';

import { useSyncExternalStore } from 'react';

const STEP = 30_000;
const subscribe = (onChange: () => void) => {
  const t = setInterval(onChange, STEP);
  return () => clearInterval(t);
};
const snapshot = () => Math.floor(Date.now() / STEP) * STEP;

/** The current time, refreshed every 30 seconds (0 while rendering on the server). */
export function useNow(): number {
  return useSyncExternalStore(subscribe, snapshot, () => 0);
}
