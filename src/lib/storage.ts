/** Small things kept on this computer. */
const NAME = 'loadcall_desk_dispatcher_name_v1';

export function loadDispatcherName(): string {
  return typeof window === 'undefined' ? '' : (window.localStorage.getItem(NAME) ?? '');
}

export function saveDispatcherName(name: string): void {
  if (typeof window !== 'undefined') window.localStorage.setItem(NAME, name);
}
