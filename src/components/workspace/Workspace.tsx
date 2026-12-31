'use client';

/**
 * What the dispatcher is working on: the carrier, truck, driver and load that every tab uses.
 * The choice is kept on this computer, so it is still there after changing tabs or closing the app.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { fetchRecords, removeRecord, saveChanges, saveNewRecord } from '@/lib/api';
import { withCarrierDefaults } from '@/lib/carrierReadiness';
import { resolveActive, type ActiveIds } from '@/lib/carrierSummary';
import { withDriverDefaults, withTruckDefaults } from '@/lib/fleet';
import { withLoadDefaults } from '@/lib/loads';
import type { Carrier, CarrierFields } from '@/types/carrier';
import type { Driver, DriverFields, Truck, TruckFields } from '@/types/fleet';
import type { MarketRate, MarketRateFields } from '@/types/flow';
import type { LoadRecord, LoadFields } from '@/types/loadRecord';

interface Data {
  carriers: Carrier[];
  trucks: Truck[];
  drivers: Driver[];
  loads: LoadRecord[];
  /** What markets pay, as typed by the dispatcher. */
  market_rates: MarketRate[];
}

interface Fields {
  carriers: CarrierFields;
  trucks: TruckFields;
  drivers: DriverFields;
  loads: LoadFields;
  market_rates: MarketRateFields;
}
type ListName = keyof Fields;

export type SaveState = { is: 'idle' | 'saving' | 'saved' } | { is: 'failed'; why: string };

interface Workspace extends Data {
  /** false until the lists are read for the first time. */
  ready: boolean;
  problem: string;
  /** Read everything again, after a save. */
  refresh: () => Promise<void>;
  active: ActiveIds;
  carrier: Carrier | null;
  truck: Truck | null;
  driver: Driver | null;
  load: LoadRecord | null;
  choose: (change: Partial<ActiveIds>) => void;
  /** Change some fields. Every tab sees it at once, and it is saved by itself a moment later. */
  edit: <L extends ListName>(list: L, id: string, change: Partial<Fields[L]> | ((now: Fields[L]) => Partial<Fields[L]>)) => void;
  add: <L extends ListName>(list: L, fields: Fields[L]) => Promise<string>;
  /** Removes the record for good. The change log keeps a copy. */
  remove: (list: ListName, id: string, why: string) => Promise<void>;
  saving: SaveState;
  retrySaving: () => void;
}

interface Job {
  list: ListName;
  id: string;
  change: Record<string, unknown>;
}
/** Wait this long after the last key, so a word is one save. */
const SAVE_AFTER_MS = 900;

const withDefaults = (list: ListName, r: unknown): unknown => {
  if (list === 'carriers') return { ...(r as Carrier), ...withCarrierDefaults(r as Carrier) };
  if (list === 'trucks') return { ...(r as Truck), ...withTruckDefaults(r as Truck) };
  if (list === 'drivers') return { ...(r as Driver), ...withDriverDefaults(r as Driver) };
  if (list === 'loads') return withLoadDefaults(r as LoadRecord);
  if (list === 'market_rates') return { city: '', state: '', outPerMile: null, inPerMile: null, loads: null, trucks: null, seenOn: '', source: '', note: '', ...(r as Partial<MarketRate>) };
  return r;
};
const applied = (data: Data, job: Job): Data => ({ ...data, [job.list]: (data[job.list] as { id: string }[]).map((r) => (r.id === job.id ? { ...r, ...job.change } : r)) });
const text = (e: unknown) => (e instanceof Error ? e.message : 'Unknown problem.');

const KEY = 'dispatch-desk.active';
const CHANGED = 'dispatch-desk-active-changed';
const NONE: ActiveIds = { carrierId: null, truckId: null, driverId: null, loadId: null };
const EMPTY: Data = { carriers: [], trucks: [], drivers: [], loads: [], market_rates: [] };

const subscribe = (tell: () => void) => {
  window.addEventListener(CHANGED, tell);
  window.addEventListener('storage', tell);
  return () => {
    window.removeEventListener(CHANGED, tell);
    window.removeEventListener('storage', tell);
  };
};
const readSaved = () => localStorage.getItem(KEY) ?? '';
const parse = (raw: string): ActiveIds => {
  try {
    return { ...NONE, ...(JSON.parse(raw || '{}') as Partial<ActiveIds>) };
  } catch {
    return NONE;
  }
};

async function readAll(): Promise<Data> {
  const [carriers, trucks, drivers, loads, market_rates] = await Promise.all([fetchRecords<Carrier>('carriers'), fetchRecords<Truck>('trucks'), fetchRecords<Driver>('drivers'), fetchRecords<LoadRecord>('loads'), fetchRecords<MarketRate>('market_rates')]);
  const full = <T,>(list: ListName, records: T[]) => records.map((r) => withDefaults(list, r) as T);
  return { carriers: full('carriers', carriers), trucks: full('trucks', trucks), drivers: full('drivers', drivers), loads: full('loads', loads), market_rates: full('market_rates', market_rates) };
}

const Context = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const value = useContext(Context);
  if (!value) throw new Error('useWorkspace needs WorkspaceProvider');
  return value;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [data, showData] = useState<Data | null>(null);
  /** The newest data, also between two draws: two quick changes must not undo each other. */
  const newest = useRef<Data | null>(null);
  const setData = useCallback((next: (d: Data | null) => Data | null) => {
    newest.current = next(newest.current);
    showData(newest.current);
  }, []);
  const [problem, setProblem] = useState('');
  const saved = useSyncExternalStore(subscribe, readSaved, () => '');

  const [saving, setSaving] = useState<SaveState>({ is: 'idle' });
  /** Changes that are not saved yet, one job per record. */
  const jobs = useRef(new Map<string, Job>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const running = useRef<Promise<void> | null>(null);

  const saveNow = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    if (jobs.current.size === 0 && !running.current) return Promise.resolve();
    running.current ??= (async () => {
      let why = '';
      while (jobs.current.size > 0 && !why) {
        setSaving({ is: 'saving' });
        for (const [key, job] of [...jobs.current]) {
          jobs.current.delete(key);
          try {
            await saveChanges(job.list, job.id, job.change);
          } catch (e) {
            // Deleted in the meantime: there is nothing left to save.
            if (!(newest.current?.[job.list] as { id: string }[] | undefined)?.some((r) => r.id === job.id)) continue;
            why = text(e);
            // Keep it, and let anything typed meanwhile win.
            jobs.current.set(key, { ...job, change: { ...job.change, ...jobs.current.get(key)?.change } });
          }
        }
      }
      setSaving((s) => (why ? { is: 'failed', why } : s.is === 'saving' ? { is: 'saved' } : s));
    })().finally(() => {
      running.current = null;
    });
    return running.current;
  }, []);

  const refresh = useCallback(async () => {
    await saveNow();
    try {
      const fresh = await readAll();
      setData(() => [...jobs.current.values()].reduce(applied, fresh));
      setProblem('');
    } catch (e) {
      setProblem(text(e));
    }
  }, [saveNow, setData]);
  useEffect(() => {
    // It reads from the server first, so nothing is set during the effect itself.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    const warn = (e: BeforeUnloadEvent) => {
      if (jobs.current.size === 0 && !running.current) return;
      void saveNow();
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [refresh, saveNow]);

  const value = useMemo<Workspace>(() => {
    const lists = data ?? EMPTY;
    const active = resolveActive(parse(saved), lists);
    const pick = <T extends { id: string }>(list: T[], id: string | null) => list.find((x) => x.id === id) ?? null;
    return {
      ...lists, ready: data !== null, problem, refresh, active,
      carrier: pick(lists.carriers, active.carrierId), truck: pick(lists.trucks, active.truckId), driver: pick(lists.drivers, active.driverId), load: pick(lists.loads, active.loadId),
      choose: (change) => {
        const before = parse(readSaved());
        // Another carrier has other trucks and drivers.
        const load = change.loadId && !('carrierId' in change) ? lists.loads.find((l) => l.id === change.loadId) : undefined;
        const own = 'carrierId' in change && change.carrierId !== before.carrierId ? { truckId: null, driverId: null }
          // A load brings its own carrier, truck and driver.
          : load?.carrierId && lists.carriers.some((c) => c.id === load.carrierId) ? { carrierId: load.carrierId, truckId: load.truckId, driverId: load.driverId } : {};
        localStorage.setItem(KEY, JSON.stringify({ ...before, ...own, ...change }));
        window.dispatchEvent(new Event(CHANGED));
      },
      edit: (list, id, change) => {
        const key = `${list}/${id}`;
        const record = (newest.current?.[list] as { id: string }[] | undefined)?.find((r) => r.id === id);
        if (!record) return;
        const fields = typeof change === 'function' ? change(record as unknown as Fields[typeof list]) : change;
        const job: Job = { list, id, change: { ...jobs.current.get(key)?.change, ...fields } };
        jobs.current.set(key, job);
        setData((d) => d && applied(d, job));
        setSaving({ is: 'saving' });
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void saveNow(), SAVE_AFTER_MS);
      },
      add: async (list, fields) => {
        const record = withDefaults(list, await saveNewRecord(list, { ...fields })) as { id: string };
        setData((d) => d && { ...d, [list]: [...d[list], record] });
        return record.id;
      },
      remove: async (list, id, why) => {
        await running.current;
        jobs.current.delete(`${list}/${id}`);
        await removeRecord(list, id, why);
        setData((d) => d && { ...d, [list]: (d[list] as { id: string }[]).filter((r) => r.id !== id) });
        // Something typed while it was being deleted.
        jobs.current.delete(`${list}/${id}`);
        if (jobs.current.size === 0 && !running.current) setSaving({ is: 'saved' });
      },
      saving,
      retrySaving: () => void saveNow(),
    };
  }, [data, problem, refresh, saved, saveNow, saving, setData]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}
