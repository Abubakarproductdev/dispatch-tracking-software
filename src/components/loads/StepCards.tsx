'use client';

import Link from 'next/link';
import { useState } from 'react';
import { SectionCard, parseNumericInput } from '@/components/ui/Controls';
import { StatusPill } from '@/components/records/RecordParts';
import { useNow } from '@/components/ui/useNow';
import { zonedToUtc } from '@/lib/booking';
import { PACKET_ITEM_LABELS, PACKET_STATUS_LABELS, getCarrierSetup } from '@/lib/brokers';
import { lateMessage, planTrip } from '@/lib/hos';
import { hasStatus } from '@/lib/tracking';
import type { Broker, PacketStatus } from '@/types/broker';
import { Choice, cardClass } from './fields';
import type { HosReport, LoadRecord } from '@/types/loadRecord';

const fieldClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950';
const labelClass = 'mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300';
const button = 'inline-flex min-h-[40px] items-center rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800';
const time = (ms: number, timeZone?: string) => new Date(ms).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: timeZone || undefined, timeZoneName: 'short' });

const SOURCES: Record<HosReport['source'], string> = { eld_screen: 'Driver read it from the ELD', driver_said: 'Driver said it', carrier_said: 'Carrier said it' };

/** The driver's hours, as reported, and whether the trip still fits. Not an ELD. */
export function HoursCard({ load, yourName, busy, onSave }: { load: LoadRecord; yourName: string; busy: boolean; onSave: (hos: HosReport) => void }) {
  const now = useNow();
  const [drive, setDrive] = useState('');
  const [duty, setDuty] = useState('');
  const [cycle, setCycle] = useState('');
  const [source, setSource] = useState<HosReport['source']>('eld_screen');
  const [note, setNote] = useState('');
  const [miles, setMiles] = useState<string | null>(null);
  const [mph, setMph] = useState('50');
  const hos = load.hos;
  const ageHours = hos && now ? (now - Date.parse(hos.at)) / 3_600_000 : null;
  const old = ageHours !== null && ageHours > 4;

  const stops = load.call.stops;
  const pickup = stops.find((s) => s.type === 'pickup');
  const last = stops[stops.length - 1];
  const milesText = miles ?? (load.call.miles.loadedMiles?.toString() ?? '');
  const milesLeft = parseNumericInput(milesText);
  const speed = parseNumericInput(mph);
  const rolling = hasStatus(load, 'loaded') || hasStatus(load, 'in_transit');
  const pickupTime = pickup?.endTime || pickup?.startTime;
  const pickupAt = pickup?.date && pickupTime ? zonedToUtc(pickup.date, pickupTime, pickup.timeZone) : null;
  const departAt = !now ? 0 : rolling || pickupAt === null ? now : Math.max(now, pickupAt);
  const due = last?.date && (last.endTime || last.startTime) ? zonedToUtc(last.date, last.endTime || last.startTime, last.timeZone) : null;
  // Hours told today say nothing about a pickup on another day: then plan with a full day.
  const useHours = hos && !old && departAt - now < 3_600_000;
  const plan = now && milesLeft && speed ? planTrip((milesLeft / speed) * 60, departAt, useHours ? { drive: hos.driveHoursLeft, duty: hos.dutyHoursLeft, cycle: hos.cycleHoursLeft } : { drive: null, duty: null, cycle: null }) : null;
  const late = plan && due ? lateMessage(plan.arriveAt, due) : null;
  const low = hos && !old && ((hos.driveHoursLeft !== null && hos.driveHoursLeft <= 1) || (hos.dutyHoursLeft !== null && hos.dutyHoursLeft <= 1));

  const save = () => {
    const report: HosReport = { driveHoursLeft: parseNumericInput(drive), dutyHoursLeft: parseNumericInput(duty), cycleHoursLeft: parseNumericInput(cycle), source, at: new Date().toISOString(), by: yourName.trim(), note: note.trim() };
    onSave(report);
    setDrive('');
    setDuty('');
    setCycle('');
    setNote('');
  };
  const numbers: [string, string, string, (v: string) => void, number][] = [
    ['hos-drive', 'Driving left (h)', drive, setDrive, 11],
    ['hos-duty', 'On duty left (h)', duty, setDuty, 14],
    ['hos-cycle', 'Week left (h)', cycle, setCycle, 70],
  ];
  const tooBig = numbers.some(([, , v, , max]) => (parseNumericInput(v) ?? 0) > max || (parseNumericInput(v) ?? 0) < 0);
  const empty = numbers.every(([, , v]) => parseNumericInput(v) === null);

  return (
    <SectionCard title="Driver’s hours" note="Not an ELD. The driver and the ELD decide.">
      <div className="space-y-4 text-sm">
        {hos ? (
          <p className={old ? 'font-medium text-amber-800 dark:text-amber-300' : ''}>
            Last report {time(Date.parse(hos.at))}: {hos.driveHoursLeft ?? '?'} h driving, {hos.dutyHoursLeft ?? '?'} h on duty, {hos.cycleHoursLeft ?? '?'} h for the week. {SOURCES[hos.source]}, written by {hos.by || 'unknown'}.{hos.note && ` ${hos.note}`}
            {old && ' This is old. Ask again.'}
          </p>
        ) : (
          <p className="text-slate-600 dark:text-slate-400">Not asked yet.</p>
        )}
        {low && <p role="alert" className="font-medium text-red-700 dark:text-red-400">Less than an hour left. The driver must stop in time: help find safe parking, and move the appointment if needed.</p>}

        <div className="grid grid-cols-3 gap-3">
          {numbers.map(([id, label, value, setValue, max]) => (
            <div key={id}>
              <label htmlFor={id} className={labelClass}>{label}</label>
              <input id={id} inputMode="decimal" value={value} placeholder={`0 to ${max}`} onChange={(e) => setValue(e.target.value)} className={fieldClass} />
            </div>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="hos-source" className={labelClass}>How do you know?</label>
            <select id="hos-source" value={source} onChange={(e) => setSource(e.target.value as HosReport['source'])} className={fieldClass}>
              {Object.entries(SOURCES).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="hos-note" className={labelClass}>Note</label>
            <input id="hos-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Next break, where they sleep" className={fieldClass} />
          </div>
        </div>
        <button type="button" onClick={save} disabled={busy || empty || tooBig || !yourName.trim()} className={button}>Save the hours</button>
        {tooBig && <p role="alert" className="font-medium text-red-700 dark:text-red-400">Check the numbers: at most 11 h driving, 14 h on duty and 70 h for the week.</p>}

        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <h3 className="mb-2 font-semibold">Does the trip fit?</h3>
          <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
            <div>
              <label htmlFor="hos-miles" className={labelClass}>Miles still to drive</label>
              <input id="hos-miles" inputMode="decimal" value={milesText} onChange={(e) => setMiles(e.target.value)} className={fieldClass} />
            </div>
            <div>
              <label htmlFor="hos-mph" className={labelClass}>Planning speed (mph)</label>
              <input id="hos-mph" inputMode="decimal" value={mph} onChange={(e) => setMph(e.target.value)} className={fieldClass} />
            </div>
          </div>
          {plan ? (
            <div className="mt-3 space-y-1">
              <p>
                {rolling ? 'From now' : `Leaving the pickup ${time(departAt, pickup?.timeZone)}`}, with {plan.breaks} short break{plan.breaks === 1 ? '' : 's'} and {plan.rests} long rest{plan.rests === 1 ? '' : 's'}: arrives about <strong>{time(plan.arriveAt, last?.timeZone)}</strong>.
                {!useHours && ' A full day of hours is assumed.'}
              </p>
              {due === null ? (
                <p className="text-amber-800 dark:text-amber-300">The delivery time is unknown, so it cannot be compared.</p>
              ) : late ? (
                <p className="font-medium text-red-700 dark:text-red-400">{late}</p>
              ) : (
                <p className="font-medium text-emerald-700 dark:text-emerald-400">Fits the delivery appointment ({time(due, last?.timeZone)}).</p>
              )}
            </div>
          ) : (
            <p className="mt-3 text-slate-600 dark:text-slate-400">Enter the miles and speed to see the arrival time.</p>
          )}
        </div>
      </div>
    </SectionCard>
  );
}

/** Where the carrier's setup with this broker stands. */
export function PacketCard({ load, broker, busy, yourName, onStatus, onNeeded }: { load: LoadRecord; broker: Broker | null; busy: boolean; yourName: string; onStatus: (status: PacketStatus) => void; onNeeded: (needed: 'yes' | 'no') => void }) {
  const needed = load.call.terms?.packetRequired ?? 'unknown';
  const approved = Boolean(broker && load.carrierId && getCarrierSetup(broker, load.carrierId).status === 'approved');
  return (
    <>
      {!approved && (
        <section className={cardClass}>
          <Choice label="Did the broker send a carrier packet?" value={needed === 'unknown' ? null : needed} disabled={busy || !yourName.trim()} options={[{ value: 'yes', label: 'Yes, fill it in' }, { value: 'no', label: 'No packet needed' }]} onChange={onNeeded} />
          {needed === 'no' && <p className="mt-3 font-semibold text-emerald-700 dark:text-emerald-400">Nothing to do here. Go on to the rate confirmation.</p>}
        </section>
      )}
      {needed !== 'no' && <PacketStatusCard load={load} broker={broker} busy={busy} yourName={yourName} onStatus={onStatus} />}
    </>
  );
}

function PacketStatusCard({ load, broker, busy, yourName, onStatus }: { load: LoadRecord; broker: Broker | null; busy: boolean; yourName: string; onStatus: (status: PacketStatus) => void }) {
  if (!broker || !load.carrierId) {
    return (
      <SectionCard title="Carrier packet with this broker">
        <p className="text-sm">{!broker ? 'No broker saved on this load yet.' : 'No carrier picked yet.'} You can still add files and tick tasks here.</p>
      </SectionCard>
    );
  }
  const setup = getCarrierSetup(broker, load.carrierId);
  return (
    <SectionCard title="Carrier packet with this broker" rightSlot={<StatusPill tone={setup.status === 'approved' ? 'green' : setup.status === 'rejected' ? 'red' : setup.status === 'sent' ? 'amber' : 'slate'}>{PACKET_STATUS_LABELS[setup.status]}</StatusPill>}>
      <div className="space-y-3 text-sm">
        <p>{load.carrierName || 'This carrier'} with {broker.companyName}{setup.sentOn && `, sent ${setup.sentOn}`}{setup.sentTo && ` to ${setup.sentTo}`}.</p>
        {broker.packetItems.length > 0 && <p className="text-slate-600 dark:text-slate-400">This broker asks for: {broker.packetItems.map((i) => PACKET_ITEM_LABELS[i]).join(', ')}.</p>}
        <div className="flex flex-wrap gap-2">
          {setup.status !== 'sent' && setup.status !== 'approved' && (
            <button type="button" disabled={busy || !yourName.trim()} onClick={() => onStatus('sent')} className={button}>Packet sent</button>
          )}
          {setup.status !== 'approved' && (
            <button type="button" disabled={busy || !yourName.trim()} onClick={() => onStatus('approved')} className={button}>Broker approved it</button>
          )}
          {setup.status !== 'rejected' && setup.status !== 'approved' && (
            <button type="button" disabled={busy || !yourName.trim()} onClick={() => onStatus('rejected')} className={button}>Broker said no</button>
          )}
          <Link href={`/brokers?id=${broker.id}`} className={button}>Open the broker</Link>
          <Link href={`/carriers?id=${load.carrierId}`} className={button}>Open the carrier’s documents</Link>
        </div>
      </div>
    </SectionCard>
  );
}
