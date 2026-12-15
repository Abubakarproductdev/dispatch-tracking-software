'use client';

import { inputClassName } from '@/components/ui/Controls';
import { useYourName } from '@/components/ui/useYourName';
import { useCallSettings } from './callSettings';

/** The dispatcher's own details. Asked once, before the first call. */
export function MyDetails({ onDone }: { onDone: () => void }) {
  const [yourName, setYourName] = useYourName();
  const [settings, setSettings] = useCallSettings();
  const rows: [id: string, label: string, value: string, set: (v: string) => void][] = [
    ['my-name', 'Your name', yourName, setYourName],
    ['my-company', 'Your company', settings.company, (v) => setSettings({ ...settings, company: v })],
    ['my-phone', 'Your phone', settings.myPhone, (v) => setSettings({ ...settings, myPhone: v })],
    ['my-fee', 'Your fee', settings.fee, (v) => setSettings({ ...settings, fee: v })],
    ['my-place', 'Your city or country', settings.place, (v) => setSettings({ ...settings, place: v })],
  ];
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        onDone();
      }}
    >
      <h1 className="text-2xl font-semibold">Who are you?</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        {rows.map(([id, label, value, set]) => (
          <div key={id}>
            <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
            <input id={id} value={value} onChange={(e) => set(e.target.value)} className={inputClassName} />
          </div>
        ))}
      </div>
      <button type="submit" disabled={!yourName.trim() || !settings.company.trim()} className="min-h-[48px] rounded-lg bg-blue-600 px-6 text-base font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
        Next
      </button>
    </form>
  );
}
