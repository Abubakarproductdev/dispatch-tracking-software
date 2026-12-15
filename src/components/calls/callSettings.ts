'use client';

/** The dispatcher's own details for the scripts. Kept on this computer only. */
import { useState, useSyncExternalStore } from 'react';

export interface CallSettings {
  company: string;
  fee: string;
  myPhone: string;
  /** Where the dispatcher calls from. */
  place: string;
}

const KEY = 'dispatch_desk_call_settings_v1';
const noSubscribe = () => () => undefined;
const read = () => (typeof window === 'undefined' ? '' : (window.localStorage.getItem(KEY) ?? ''));

const parse = (raw: string): CallSettings => {
  const empty = { company: '', fee: '', myPhone: '', place: '' };
  try {
    return { ...empty, ...(JSON.parse(raw || '{}') as Partial<CallSettings>) };
  } catch {
    return empty;
  }
};

export function useCallSettings(): [CallSettings, (next: CallSettings) => void] {
  const saved = useSyncExternalStore(noSubscribe, read, () => '');
  const [typed, setTyped] = useState<CallSettings | null>(null);
  return [
    typed ?? parse(saved),
    (next) => {
      setTyped(next);
      window.localStorage.setItem(KEY, JSON.stringify(next));
    },
  ];
}
