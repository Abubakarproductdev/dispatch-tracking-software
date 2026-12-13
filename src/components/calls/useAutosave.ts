'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Saves shortly after every change, one save at a time and always the newest one.
 * Leaving the page saves what is still waiting. `stop` waits for a running save, before the call is finished.
 */
export function useAutosave<T>(value: T, save: (value: T) => Promise<unknown>) {
  const [failed, setFailed] = useState(false);
  const snapshot = JSON.stringify(value);
  const saved = useRef(snapshot);
  const latest = useRef(snapshot);
  const stopped = useRef(false);
  const running = useRef<Promise<void>>(Promise.resolve());
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
    latest.current = snapshot;
  });

  const flush = useCallback(() => {
    running.current = running.current.then(async () => {
      const next = latest.current;
      if (stopped.current || next === saved.current) return;
      try {
        await saveRef.current(JSON.parse(next) as T);
        saved.current = next;
        setFailed(false);
      } catch {
        if (!stopped.current) setFailed(true);
      }
    });
    return running.current;
  }, []);

  useEffect(() => {
    if (snapshot === saved.current) return;
    const timer = setTimeout(flush, 700);
    return () => clearTimeout(timer);
  }, [snapshot, flush]);
  useEffect(() => () => void flush(), [flush]);

  const stop = useCallback(() => {
    stopped.current = true;
    return running.current;
  }, []);
  const resume = useCallback(() => {
    stopped.current = false;
  }, []);
  return { failed, stop, resume };
}
