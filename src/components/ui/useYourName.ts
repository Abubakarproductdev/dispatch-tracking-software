'use client';

import { useState, useSyncExternalStore } from 'react';
import { loadDispatcherName, saveDispatcherName } from '@/lib/storage';

const noSubscribe = () => () => undefined;

/** The dispatcher's name (saved on this computer), used for "who did it" in the change log. */
export function useYourName(): [string, (name: string) => void] {
  const saved = useSyncExternalStore(noSubscribe, loadDispatcherName, () => '');
  const [typed, setTyped] = useState<string | null>(null);
  return [
    typed ?? saved,
    (name: string) => {
      setTyped(name);
      saveDispatcherName(name);
    },
  ];
}
