import type { LoadDraft, TruckProfile } from '@/types/load';
import { DEFAULT_TRUCK_PROFILES, createEmptyLoadDraft } from './defaults';

const STORAGE_KEYS = {
  CURRENT_DRAFT: 'loadcall_desk_current_draft_v1',
  SAVED_LOADS: 'loadcall_desk_saved_loads_v1',
  TRUCK_PROFILES: 'loadcall_desk_truck_profiles_v1',
  DISPATCHER_NAME: 'loadcall_desk_dispatcher_name_v1',
  DISPATCHER_PHONE: 'loadcall_desk_dispatcher_phone_v1',
  THEME: 'loadcall_desk_theme_v1',
};

function safeParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function loadTruckProfiles(): TruckProfile[] {
  if (typeof window === 'undefined') return DEFAULT_TRUCK_PROFILES;
  const parsed = safeParse<TruckProfile[]>(
    window.localStorage.getItem(STORAGE_KEYS.TRUCK_PROFILES)
  );
  if (Array.isArray(parsed) && parsed.length > 0) {
    return parsed;
  }
  return DEFAULT_TRUCK_PROFILES;
}

/** Only the truck profiles the user saved in the Call Desk (never the built-in samples). */
export function loadUserSavedTruckProfiles(): TruckProfile[] {
  if (typeof window === 'undefined') return [];
  const parsed = safeParse<TruckProfile[]>(
    window.localStorage.getItem(STORAGE_KEYS.TRUCK_PROFILES)
  );
  return Array.isArray(parsed) ? parsed : [];
}

export function saveTruckProfiles(profiles: TruckProfile[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(
    STORAGE_KEYS.TRUCK_PROFILES,
    JSON.stringify(profiles)
  );
}

export function loadCurrentDraft(trucks: TruckProfile[]): LoadDraft {
  if (typeof window === 'undefined') {
    return createEmptyLoadDraft(trucks[0]);
  }
  const parsed = safeParse<LoadDraft>(
    window.localStorage.getItem(STORAGE_KEYS.CURRENT_DRAFT)
  );
  if (parsed && typeof parsed === 'object' && parsed.broker && parsed.stops) {
    return parsed;
  }
  const dispatcherName = loadDispatcherName();
  return createEmptyLoadDraft(trucks[0], dispatcherName);
}

export function saveCurrentDraft(draft: LoadDraft): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEYS.CURRENT_DRAFT, JSON.stringify(draft));
}

export function loadSavedLoads(): LoadDraft[] {
  if (typeof window === 'undefined') return [];
  const parsed = safeParse<LoadDraft[]>(
    window.localStorage.getItem(STORAGE_KEYS.SAVED_LOADS)
  );
  return Array.isArray(parsed) ? parsed : [];
}

export function saveLoadToSavedList(draft: LoadDraft): LoadDraft[] {
  const existing = loadSavedLoads();
  const updatedDraft: LoadDraft = {
    ...draft,
    updatedAt: new Date().toISOString(),
  };
  const idx = existing.findIndex((item) => item.id === updatedDraft.id);
  const next =
    idx >= 0
      ? existing.map((item, i) => (i === idx ? updatedDraft : item))
      : [updatedDraft, ...existing];
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEYS.SAVED_LOADS, JSON.stringify(next));
  }
  return next;
}

export function deleteSavedLoad(loadId: string): LoadDraft[] {
  const next = loadSavedLoads().filter((item) => item.id !== loadId);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEYS.SAVED_LOADS, JSON.stringify(next));
  }
  return next;
}

export function loadDispatcherName(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(STORAGE_KEYS.DISPATCHER_NAME) ?? '';
}

export function saveDispatcherName(name: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEYS.DISPATCHER_NAME, name);
}

/** The dispatcher's work phone, printed on driver sheets. Not sensitive. */
export function loadDispatcherPhone(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(STORAGE_KEYS.DISPATCHER_PHONE) ?? '';
}

export function saveDispatcherPhone(phone: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEYS.DISPATCHER_PHONE, phone);
}

export function loadThemePreference(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  const stored = window.localStorage.getItem(STORAGE_KEYS.THEME);
  return stored === 'dark' ? 'dark' : 'light';
}

export function saveThemePreference(theme: 'light' | 'dark'): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEYS.THEME, theme);
}

export function clearAllLocalData(): void {
  if (typeof window === 'undefined') return;
  Object.values(STORAGE_KEYS).forEach((key) => {
    window.localStorage.removeItem(key);
  });
}
