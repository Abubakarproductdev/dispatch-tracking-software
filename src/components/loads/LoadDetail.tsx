'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { SectionCard } from '@/components/ui/Controls';
import { StatusPill } from '@/components/records/RecordParts';
import { fetchRecord } from '@/lib/api';
import { formatCurrency } from '@/lib/calculations';
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import { routeSummary, stageLabel } from '@/lib/loads';
import type { LoadRecord } from '@/types/loadRecord';

/** Shows a value, or "Unknown" when nothing was entered. Never fills in a guess. */
function show(value: unknown): string {
  if (value === null || value === undefined) return 'Unknown';
  if (typeof value === 'string') return value.trim() || 'Unknown';
  if (typeof value === 'number') return Number.isFinite(value) ? value.toLocaleString('en-US') : 'Unknown';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

const YES_NO: Record<string, string> = { yes: 'Yes', no: 'No', unknown: 'Unknown', pending: 'Pending' };
const yn = (v: string) => YES_NO[v] ?? show(v);
const money = (v: number | null) => (v === null ? 'Unknown' : formatCurrency(v));

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</dt>
          <dd className="mt-0.5">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Read-only view of a load. Step 7 turns this into the full Load page (stage bar, next action, checklist). */
export function LoadDetail({ id }: { id: string }) {
  const [load, setLoad] = useState<LoadRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchRecord<LoadRecord>('loads', id)
      .then(setLoad)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not open this load.'));
  }, [id]);

  const back = (
    <Link href="/loads" className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300">
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      All loads
    </Link>
  );

  if (error) {
    return (
      <main className="mx-auto w-full max-w-[1100px] flex-1 px-4 py-6 sm:px-6">
        {back}
        <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-400">{error}</p>
      </main>
    );
  }
  if (!load) return <main className="flex-1 p-6 text-sm text-slate-500">Loading load…</main>;

  const c = load.call;
  const accessorials = Object.values(c.accessorials).filter((a) => a.applies === 'yes');

  return (
    <main className="mx-auto flex w-full max-w-[1100px] flex-1 flex-col gap-4 px-4 py-6 sm:px-6">
      {back}
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Load {load.brokerLoadNumber || '(no load # yet)'}</h1>
        <StatusPill tone="slate">{stageLabel(load.stage)}</StatusPill>
        <span className="text-sm text-slate-500 dark:text-slate-400">{routeSummary(c)}</span>
      </header>

      <SectionCard title="Broker">
        <Facts
          rows={[
            ['Broker', load.brokerId ? <Link className="text-blue-700 hover:underline dark:text-blue-300" href="/brokers">{show(load.brokerName)}</Link> : show(load.brokerName)],
            ['MC number', show(c.broker.mcNumber)],
            ['Broker load #', show(load.brokerLoadNumber)],
            ['Contact', show(c.broker.contactName)],
            ['Phone', show(c.broker.phone)],
            ['Email', show(c.broker.email)],
          ]}
        />
      </SectionCard>

      <SectionCard title="Carrier & truck">
        <Facts
          rows={[
            ['Carrier', load.carrierName || 'Not linked: pick a saved truck on the Call Desk'],
            ['Truck', show(load.truckLabel)],
            ['Dispatcher', show(load.dispatcherName)],
          ]}
        />
      </SectionCard>

      <SectionCard title="Freight">
        <Facts
          rows={[
            ['Commodity', show(c.freight.commodity)],
            ['Weight (lbs)', show(c.freight.totalWeightLbs)],
            ['Pallets', show(c.freight.pallets)],
            ['Pieces', show(c.freight.pieces)],
            ['Equipment', EQUIPMENT_LABELS[c.loadBasics.equipmentRequired] ?? 'Unknown'],
            ['Hazmat', yn(c.loadBasics.hazmat)],
          ]}
        />
        {c.freight.specialHandlingNotes.trim() && <p className="mt-3 text-sm">Handling: {c.freight.specialHandlingNotes}</p>}
      </SectionCard>

      <SectionCard title={`Stops (${c.stops.length})`}>
        <ol className="flex flex-col gap-3">
          {c.stops.map((s, i) => (
            <li key={s.id} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800">
              <p className="font-semibold">
                {i + 1}. {s.type === 'pickup' ? 'Pickup' : 'Delivery'}: {show(s.facilityName)}
              </p>
              <p>{[s.streetAddress, s.city, s.state, s.zip].map((x) => x.trim()).filter(Boolean).join(', ') || 'Address unknown'}</p>
              <p className="text-slate-600 dark:text-slate-300">
                {show(s.date)} · {s.startTime || s.endTime ? `${s.startTime || '?'}–${s.endTime || '?'}` : 'time unknown'} · {s.timeZone || 'time zone unknown'}
                {' · '}appointment {yn(s.appointmentRequired)}
                {s.referenceNumber.trim() && ` · ref ${s.referenceNumber}`}
              </p>
            </li>
          ))}
        </ol>
      </SectionCard>

      <SectionCard title="Miles">
        <Facts
          rows={[
            ['Truck now at', show(c.miles.currentTruckLocation)],
            ['Empty to pickup', show(c.miles.deadheadToPickup)],
            ['Loaded miles', show(c.miles.loadedMiles)],
            ['Empty after delivery', show(c.miles.emptyAfterDelivery)],
            ['Miles confirmed', c.miles.mileageConfirmed ? 'Yes' : 'No'],
          ]}
        />
      </SectionCard>

      <SectionCard title="Rate" subtitle="Lumper money is kept separate: it is not carrier pay.">
        <Facts
          rows={[
            ['Broker rate', money(c.rate.brokerBaseRate)],
            ['All-in?', yn(c.rate.isAllIn)],
            ['Linehaul', money(c.rate.linehaul)],
            ['Fuel surcharge', money(c.rate.fuelSurcharge)],
            ['Confirmed extra pay', money(c.rate.confirmedAdditionalCarrierPay)],
          ]}
        />
        <div className="mt-4 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Lumper (separate)</p>
          <Facts
            rows={[
              ['Lumper expected', yn(c.lumper.expected)],
              ['Estimated amount', money(c.lumper.estimatedAmount)],
              ['Who pays first', c.lumper.whoPaysFirst === 'unknown' ? 'Unknown' : show(c.lumper.whoPaysFirst).replace(/_/g, ' ')],
              ['Receipt required', yn(c.lumper.receiptRequired)],
            ]}
          />
        </div>
      </SectionCard>

      <SectionCard title="Extra charges (accessorials)">
        {accessorials.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">None marked as applying.</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {accessorials.map((a) => (
              <li key={a.id}>
                <span className="font-semibold">{a.customName || a.id.replace(/_/g, ' ')}</span>: {show(a.amount)}
                {a.freeTimeHours && ` · ${a.freeTimeHours} h free`}
                {a.condition && ` · ${a.condition}`}
                {a.confirmedInWriting ? ' · confirmed in writing' : ' · not confirmed in writing'}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Tracking & notes">
        <Facts
          rows={[
            ['Tracking app', c.tracking.appRequired === 'yes' ? show(c.tracking.appName) : yn(c.tracking.appRequired)],
            ['Check calls', show(c.tracking.checkCallFrequency)],
          ]}
        />
        <p className="mt-3 whitespace-pre-wrap text-sm">{c.callNotes.trim() ? c.callNotes : 'No call notes.'}</p>
      </SectionCard>
    </main>
  );
}
