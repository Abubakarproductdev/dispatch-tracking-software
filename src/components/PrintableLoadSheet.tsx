'use client';

import React from 'react';
import type { LoadDraft, TruckProfile } from '@/types/load';
import {
  formatCurrency,
  formatRatePerMile,
  type RateCalculationResult,
} from '@/lib/calculations';
import {
  BOOKING_CHECKLIST_ITEMS,
  type BookingEvaluation,
} from '@/lib/bookingStatus';
import { ACCESSORIAL_DEFINITIONS, EQUIPMENT_LABELS } from '@/lib/defaults';

interface PrintableLoadSheetProps {
  draft: LoadDraft;
  calc: RateCalculationResult;
  bookingEval: BookingEvaluation;
  activeTruck: TruckProfile | null;
}

export function PrintableLoadSheet({
  draft,
  calc,
  bookingEval,
  activeTruck,
}: PrintableLoadSheetProps) {
  return (
    <div className="print-only hidden p-6 text-xs text-black">
      <div className="flex items-start justify-between border-b-2 border-black pb-3">
        <div>
          <h1 className="text-xl font-bold">LoadCall Desk — Load Sheet</h1>
          <p className="text-[11px]">
            Decision aid only. Carrier approval required before booking.
          </p>
        </div>
        <div className="text-right text-[11px]">
          <div>Printed: {new Date().toLocaleString()}</div>
          <div>Dispatcher: {draft.dispatcherName || '—'}</div>
          <div>
            Status: <strong>{bookingEval.statusLabel}</strong>
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4">
        <div className="rounded border border-slate-400 p-3">
          <h2 className="mb-1.5 border-b border-slate-300 pb-1 font-bold uppercase">
            Carrier &amp; Truck
          </h2>
          <div>
            <strong>Carrier:</strong> {activeTruck?.carrierName ?? '—'}
          </div>
          <div>
            <strong>Truck:</strong> {activeTruck?.truckLabel ?? '—'}
          </div>
          <div>
            <strong>Equipment:</strong>{' '}
            {EQUIPMENT_LABELS[draft.loadBasics.equipmentRequired]} (
            {draft.loadBasics.requiredLengthFeet ?? '—'} ft)
          </div>
          <div>
            <strong>Hazmat:</strong> {draft.loadBasics.hazmat.toUpperCase()} |{' '}
            <strong>High Value:</strong>{' '}
            {draft.loadBasics.highValueOrSpecial.toUpperCase()}
          </div>
        </div>

        <div className="rounded border border-slate-400 p-3">
          <h2 className="mb-1.5 border-b border-slate-300 pb-1 font-bold uppercase">
            Broker Details
          </h2>
          <div>
            <strong>Company:</strong> {draft.broker.companyName || '—'} (Verified:{' '}
            {draft.broker.verified
              ? `Yes — ${draft.broker.verificationSourceDate || 'n/a'}`
              : 'No'}
            )
          </div>
          <div>
            <strong>Contact:</strong> {draft.broker.contactName || '—'} |{' '}
            {draft.broker.phone || '—'} | {draft.broker.email || '—'}
          </div>
          <div>
            <strong>MC / Broker ID:</strong> {draft.broker.mcNumber || '—'} |{' '}
            <strong>Load ID:</strong> {draft.broker.loadId || '—'}
          </div>
        </div>
      </div>

      <div className="mt-4 rounded border border-slate-400 p-3">
        <h2 className="mb-1.5 border-b border-slate-300 pb-1 font-bold uppercase">
          Freight &amp; Stops
        </h2>
        <div className="mb-2">
          <strong>Commodity:</strong> {draft.freight.commodity || '—'} |{' '}
          <strong>Weight:</strong>{' '}
          {draft.freight.totalWeightLbs
            ? `${draft.freight.totalWeightLbs.toLocaleString()} lbs`
            : '—'}{' '}
          | <strong>Pallets:</strong> {draft.freight.pallets ?? '—'} |{' '}
          <strong>Pieces:</strong> {draft.freight.pieces ?? '—'} |{' '}
          <strong>Stackable:</strong> {draft.freight.stackable.toUpperCase()}
        </div>
        <table className="w-full border-collapse text-left text-[11px]">
          <thead>
            <tr className="border-b border-slate-400">
              <th className="py-1 pr-2">Stop</th>
              <th className="py-1 pr-2">Facility &amp; Address</th>
              <th className="py-1 pr-2">Date / Window</th>
              <th className="py-1 pr-2">Appt / Method</th>
              <th className="py-1">Ref #</th>
            </tr>
          </thead>
          <tbody>
            {draft.stops.map((s, idx) => (
              <tr key={s.id} className="border-b border-slate-200">
                <td className="py-1 pr-2 font-bold uppercase">
                  #{idx + 1} {s.type}
                </td>
                <td className="py-1 pr-2">
                  {s.facilityName || '—'} —{' '}
                  {[s.streetAddress, s.city, s.state, s.zip]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </td>
                <td className="py-1 pr-2">
                  {s.date || '—'} {s.startTime}
                  {s.endTime ? `-${s.endTime}` : ''} ({s.timeZone})
                </td>
                <td className="py-1 pr-2">
                  Appt: {s.appointmentConfirmed} | FCFS: {s.fcfs} |{' '}
                  {s.loadingMethod}
                </td>
                <td className="py-1">{s.referenceNumber || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4">
        <div className="rounded border border-slate-400 p-3">
          <h2 className="mb-1.5 border-b border-slate-300 pb-1 font-bold uppercase">
            Miles &amp; Rate Summary
          </h2>
          <div>
            <strong>Miles ({draft.miles.mileageSource}):</strong> Loaded{' '}
            {calc.loadedMiles} mi | Deadhead {calc.totalDeadheadMiles} mi | Total{' '}
            {calc.totalMiles} mi (
            {draft.miles.mileageConfirmed ? 'Confirmed' : 'Unconfirmed'})
          </div>
          <div>
            <strong>Carrier Revenue (Offer):</strong>{' '}
            {formatCurrency(calc.carrierRevenue)} (
            {formatRatePerMile(calc.ratePerLoadedMile)} loaded /{' '}
            {formatRatePerMile(calc.effectiveRateAllMiles)} all miles)
          </div>
          <div>
            <strong>Minimum Floor:</strong>{' '}
            {formatCurrency(calc.minimumRateToAccept)} |{' '}
            <strong>Suggested Ask:</strong>{' '}
            {formatCurrency(calc.recommendedOpeningAsk)}
          </div>
          <div>
            <strong>Lumper Reimb. (Excluded):</strong>{' '}
            {formatCurrency(calc.lumperReimbursementExcluded)} (Expected:{' '}
            {draft.lumper.expected})
          </div>
          <div className="mt-1 font-bold">{calc.resultLabel}</div>
        </div>

        <div className="rounded border border-slate-400 p-3">
          <h2 className="mb-1.5 border-b border-slate-300 pb-1 font-bold uppercase">
            Agreed Accessorials &amp; Tracking
          </h2>
          {ACCESSORIAL_DEFINITIONS.filter(
            (def) => draft.accessorials[def.key].applies === 'yes'
          ).map((def) => {
            const item = draft.accessorials[def.key];
            return (
              <div key={def.key}>
                <strong>{def.label}:</strong> {item.amount || 'n/a'} (
                {item.confirmedInWriting
                  ? 'Confirmed in writing'
                  : 'Not yet in writing'}
                )
              </div>
            );
          })}
          <div className="mt-1">
            <strong>Tracking:</strong> {draft.tracking.appRequired.toUpperCase()}{' '}
            {draft.tracking.appName ? `(${draft.tracking.appName})` : ''} | POD
            photo: {draft.tracking.photoPodBolRequired.toUpperCase()}
          </div>
        </div>
      </div>

      <div className="mt-4 rounded border border-slate-400 p-3">
        <h2 className="mb-1.5 border-b border-slate-300 pb-1 font-bold uppercase">
          Before Booking Checklist
        </h2>
        <div className="grid grid-cols-2 gap-1">
          {BOOKING_CHECKLIST_ITEMS.map((item) => (
            <div key={item.key}>
              [{draft.bookingChecklist[item.key] ? 'X' : ' '}] {item.label}
            </div>
          ))}
        </div>
      </div>

      {draft.callNotes && (
        <div className="mt-4 rounded border border-slate-400 p-3">
          <h2 className="mb-1 font-bold uppercase">Call Notes</h2>
          <p className="whitespace-pre-wrap">{draft.callNotes}</p>
        </div>
      )}
    </div>
  );
}
