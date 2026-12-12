'use client';

import { useState } from 'react';
import { Mail, Phone } from 'lucide-react';
import { SectionCard } from '@/components/ui/Controls';
import { EXCEPTION_STAGES, LOAD_STAGES, stageLabel } from '@/lib/loads';
import { isExceptionStage, stageIndex } from '@/lib/loadStages';
import type { LoadRecord, LoadStage } from '@/types/loadRecord';
import type { Driver, Truck } from '@/types/fleet';

const buttonClass =
  'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50';

/** Go back a stage, or mark the load cancelled / rejected / TONU / problem. A reason is required. */
export function ChangeStageCard({
  load,
  busy,
  onChange,
}: {
  load: Pick<LoadRecord, 'stage' | 'stageBeforeException'>;
  busy: boolean;
  onChange: (to: LoadStage, reason: string) => void;
}) {
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const options: { id: LoadStage; label: string }[] = [];
  if (isExceptionStage(load.stage)) {
    const back = load.stageBeforeException ?? 'found';
    options.push({ id: back, label: `Back to “${stageLabel(back)}”` });
    for (const s of EXCEPTION_STAGES) if (s.id !== load.stage) options.push({ id: s.id, label: s.label });
  } else {
    const i = stageIndex(load.stage);
    if (i > 0) options.push({ id: LOAD_STAGES[i - 1].id, label: `Back one step to “${LOAD_STAGES[i - 1].label}”` });
    if (load.stage !== 'paid') options.push(...EXCEPTION_STAGES);
  }
  if (options.length === 0) return null;

  return (
    <SectionCard title="Change stage" subtitle="For when things go off plan. A reason is required.">
      <div className="flex flex-col gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">New stage</span>
          <select value={to} onChange={(e) => setTo(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950">
            <option value="">Choose…</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Reason</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Broker cancelled: shipper not ready" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950" />
        </label>
        <button
          type="button"
          disabled={busy || !to || !reason.trim()}
          onClick={() => {
            onChange(to as LoadStage, reason.trim());
            setTo('');
            setReason('');
          }}
          className={`${buttonClass} border border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800`}
        >
          Change stage
        </button>
      </div>
    </SectionCard>
  );
}

export function AssignmentCard({
  load,
  trucks,
  drivers,
  carrierNames,
  busy,
  onAssignTruck,
  onAssignDriver,
  ownerName = '',
  onAddOwner,
}: {
  load: LoadRecord;
  trucks: Truck[];
  drivers: Driver[];
  carrierNames: Record<string, string>;
  busy: boolean;
  onAssignTruck: (truckId: string | null) => void;
  onAssignDriver: (driverId: string | null) => void;
  /** Set when the owner drives the truck (owner-operator). */
  ownerName?: string;
  onAddOwner?: () => void;
}) {
  const carrierDrivers = drivers.filter((d) => load.carrierId && d.carrierId === load.carrierId);
  const driver = drivers.find((d) => d.id === load.driverId);
  return (
    <SectionCard title="Carrier, truck & driver">
      <div className="flex flex-col gap-3 text-sm">
        <p>
          <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Carrier</span>
          {load.carrierName || 'Not linked yet: pick a truck'}
        </p>
        <label>
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Truck</span>
          <select
            value={load.truckId ?? ''}
            disabled={busy}
            onChange={(e) => onAssignTruck(e.target.value || null)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">No truck</option>
            {trucks.map((t) => (
              <option key={t.id} value={t.id}>
                Unit {t.unitNumber || '?'} · {(t.carrierId && carrierNames[t.carrierId]) || 'no carrier'}
                {t.status === 'out_of_service' ? ' (out of service)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Driver</span>
          <select
            value={load.driverId ?? ''}
            disabled={busy || !load.carrierId}
            onChange={(e) => onAssignDriver(e.target.value || null)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">No driver</option>
            {carrierDrivers.map((d) => (
              <option key={d.id} value={d.id}>{d.name}{d.status !== 'available' ? ` (${d.status.replace('_', ' ')})` : ''}</option>
            ))}
            {driver && !carrierDrivers.includes(driver) && <option value={driver.id}>{driver.name} (other carrier)</option>}
          </select>
          {load.carrierId && carrierDrivers.length === 0 && (
            <span className="mt-1 block text-xs text-slate-500">This carrier has no drivers yet. Add them on Drivers & Trucks.</span>
          )}
        </label>
        {load.carrierId && carrierDrivers.length === 0 && ownerName && onAddOwner && (
          <button type="button" disabled={busy} onClick={onAddOwner} className={`${buttonClass} border border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800`}>
            The owner drives: add {ownerName} as the driver
          </button>
        )}
        {driver?.phone && (
          <a href={`tel:${driver.phone}`} className="inline-flex items-center gap-1.5 font-semibold text-blue-700 hover:underline dark:text-blue-300">
            <Phone className="h-4 w-4" aria-hidden="true" /> Call {driver.name}: {driver.phone}
          </a>
        )}
      </div>
    </SectionCard>
  );
}

export function ContactsCard({ load }: { load: LoadRecord }) {
  const b = load.call.broker;
  const stopContacts = load.call.stops.filter((s) => s.contactName.trim() || s.contactPhone.trim());
  if (!b.contactName && !b.phone && !b.email && stopContacts.length === 0) return null;
  return (
    <SectionCard title="Key contacts">
      <ul className="flex flex-col gap-3 text-sm">
        {(b.contactName || b.phone || b.email) && (
          <li>
            <span className="font-semibold">{b.contactName || 'Broker'}</span> <span className="text-slate-500">· {load.brokerName || 'broker'}</span>
            <span className="mt-0.5 flex flex-wrap gap-3">
              {b.phone && <a className="inline-flex items-center gap-1 text-blue-700 hover:underline dark:text-blue-300" href={`tel:${b.phone}`}><Phone className="h-3.5 w-3.5" aria-hidden="true" />{b.phone}</a>}
              {b.email && <a className="inline-flex items-center gap-1 text-blue-700 hover:underline dark:text-blue-300" href={`mailto:${b.email}`}><Mail className="h-3.5 w-3.5" aria-hidden="true" />{b.email}</a>}
            </span>
          </li>
        )}
        {stopContacts.map((s) => (
          <li key={s.id}>
            <span className="font-semibold">{s.contactName || 'Contact'}</span>{' '}
            <span className="text-slate-500">· {s.type === 'pickup' ? 'Pickup' : 'Delivery'} {s.facilityName}</span>
            {s.contactPhone && (
              <a className="mt-0.5 flex items-center gap-1 text-blue-700 hover:underline dark:text-blue-300" href={`tel:${s.contactPhone}`}>
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />{s.contactPhone}
              </a>
            )}
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
