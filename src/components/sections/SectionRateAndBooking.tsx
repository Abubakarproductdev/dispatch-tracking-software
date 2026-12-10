'use client';

import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  DollarSign,
  ShieldAlert,
} from 'lucide-react';
import type { LoadDraft, MarketSource, TruckProfile } from '@/types/load';
import {
  formatCurrency,
  formatRatePerMile,
  type RateCalculationResult,
} from '@/lib/calculations';
import {
  BOOKING_CHECKLIST_ITEMS,
  type BookingEvaluation,
} from '@/lib/bookingStatus';
import { EQUIPMENT_LABELS, TECHNICAL_TERM_HINTS } from '@/lib/defaults';
import {
  FieldLabel,
  MoreDetailsAccordion,
  SegmentedControl,
  SectionCard,
  inputClassName,
  parseNumericInput,
  preventEnterSubmit,
} from '@/components/ui/Controls';

interface SectionRateAndBookingProps {
  draft: LoadDraft;
  calc: RateCalculationResult;
  bookingEval: BookingEvaluation;
  activeTruck: TruckProfile | null;
  onUpdateDraft: (updater: (prev: LoadDraft) => LoadDraft) => void;
}

export function SectionRateAndBooking({
  draft,
  calc,
  bookingEval,
  activeTruck,
  onUpdateDraft,
}: SectionRateAndBookingProps) {
  const updateRate = <K extends keyof LoadDraft['rate']>(
    field: K,
    value: LoadDraft['rate'][K]
  ) => {
    onUpdateDraft((prev) => ({
      ...prev,
      rate: { ...prev.rate, [field]: value },
    }));
  };

  const toggleChecklist = (
    key: keyof LoadDraft['bookingChecklist'],
    checked: boolean
  ) => {
    onUpdateDraft((prev) => {
      const nextChecklist = {
        ...prev.bookingChecklist,
        [key]: checked,
      };
      // Never leave manuallyMarkedBooked true if prerequisites are unchecked
      if (
        !nextChecklist.carrierApprovedLoadAndRate ||
        !nextChecklist.rateConfirmationReceived ||
        !nextChecklist.rateConfirmationMatches
      ) {
        nextChecklist.manuallyMarkedBooked = false;
        nextChecklist.manuallyBookedAt = '';
      }
      return {
        ...prev,
        bookingChecklist: nextChecklist,
      };
    });
  };

  const handleManualBookedToggle = (checked: boolean) => {
    if (!bookingEval.canMarkBookedManually && checked) return;
    onUpdateDraft((prev) => ({
      ...prev,
      bookingChecklist: {
        ...prev.bookingChecklist,
        manuallyMarkedBooked: checked,
        manuallyBookedAt: checked ? new Date().toLocaleString() : '',
      },
    }));
  };

  const resultBannerStyles = {
    below_target:
      'border-red-300 bg-red-50 text-red-950 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-100',
    meets_target:
      'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-100',
    above_target:
      'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-100',
    incomplete:
      'border-slate-300 bg-slate-100 text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100',
  }[calc.resultStatus];

  const bookingStatusStyles = {
    not_ready:
      'border-red-300 bg-red-50 text-red-950 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-100',
    ready_for_carrier_approval:
      'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-100',
    approved_by_carrier:
      'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-100',
  }[bookingEval.state];

  const brokenOutSum =
    (draft.rate.linehaul ?? 0) + (draft.rate.fuelSurcharge ?? 0);

  return (
    <div className="space-y-4" onKeyDown={preventEnterSubmit}>
      {/* Required Notice */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
        <span className="inline-flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          Decision aid only — Carrier approval required before booking.
        </span>
        <span className="font-normal opacity-85">
          All currency is USD. Lumper pass-throughs are excluded from carrier revenue.
        </span>
      </div>

      {/* Rate Calculator Inputs & Live Output */}
      <SectionCard
        title="Rate Calculator"
        subtitle="Compare the broker offer against your carrier floor and manually entered DAT/Truckstop benchmarks."
        rightSlot={
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <Calculator className="h-3.5 w-3.5 text-blue-600" />
            Live Update
          </span>
        }
      >
        {/* Validation errors & warnings */}
        {calc.validationErrors.length > 0 && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
          >
            <div className="font-bold">Input Validation Issue:</div>
            <ul className="mt-1 list-disc pl-5">
              {calc.validationErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Prominent Result Banner */}
        <div
          className={`mb-4 rounded-xl border p-4 transition-colors ${resultBannerStyles}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">
                Rate Decision Result
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-lg font-extrabold">
                {calc.resultStatus === 'below_target' && (
                  <AlertCircle className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                )}
                {calc.resultStatus === 'meets_target' && (
                  <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                )}
                {calc.resultStatus === 'above_target' && (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                )}
                <span>{calc.resultLabel}</span>
              </div>
            </div>
            <div className="rounded-lg border border-current/20 bg-white/60 px-3 py-1.5 text-xs font-bold dark:bg-slate-950/40">
              Carrier approval required before booking
            </div>
          </div>

          {/* 10 Key Calculated Numbers */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-lg bg-white/80 p-2.5 dark:bg-slate-950/50">
              <div className="text-[11px] font-medium opacity-75">
                Broker Offer (Carrier Rev)
              </div>
              <div className="mt-0.5 font-mono text-lg font-extrabold">
                {calc.hasOffer ? formatCurrency(calc.carrierRevenue) : '—'}
              </div>
              <div className="text-[10px] opacity-70">
                Base + guaranteed pay
              </div>
            </div>

            <div className="rounded-lg bg-white/80 p-2.5 dark:bg-slate-950/50">
              <div className="text-[11px] font-medium opacity-75">
                Rate / Loaded Mile
              </div>
              <div className="mt-0.5 font-mono text-lg font-extrabold">
                {formatRatePerMile(calc.ratePerLoadedMile)}
              </div>
              <div className="text-[10px] opacity-70">
                {calc.loadedMiles.toLocaleString()} loaded mi
              </div>
            </div>

            <div className="rounded-lg bg-white/80 p-2.5 dark:bg-slate-950/50">
              <div className="text-[11px] font-medium opacity-75">
                Effective All-Mile Rate
              </div>
              <div className="mt-0.5 font-mono text-lg font-extrabold">
                {formatRatePerMile(calc.effectiveRateAllMiles)}
              </div>
              <div className="text-[10px] opacity-70">
                {calc.totalMiles.toLocaleString()} total mi (incl. DH)
              </div>
            </div>

            <div className="rounded-lg bg-white/80 p-2.5 dark:bg-slate-950/50">
              <div className="text-[11px] font-medium opacity-75">
                Minimum Target Floor
              </div>
              <div className="mt-0.5 font-mono text-lg font-extrabold">
                {calc.isMinimumReliable
                  ? formatCurrency(calc.minimumRateToAccept)
                  : calc.minimumRateToAccept !== null
                  ? `${formatCurrency(calc.minimumRateToAccept)}*`
                  : '—'}
              </div>
              <div className="text-[10px] opacity-70">
                Do not go below w/o approval
              </div>
            </div>

            <div className="rounded-lg bg-white/80 p-2.5 dark:bg-slate-950/50">
              <div className="text-[11px] font-medium opacity-75">
                Suggested Opening Ask
              </div>
              <div className="mt-0.5 font-mono text-lg font-extrabold text-blue-700 dark:text-blue-400">
                {calc.isMinimumReliable || calc.recommendedOpeningAsk !== null
                  ? formatCurrency(calc.recommendedOpeningAsk)
                  : '—'}
              </div>
              <div className="text-[10px] opacity-70">
                Includes {draft.rate.negotiationBufferPercent ?? 0}% user buffer
              </div>
            </div>
          </div>

          {/* Secondary metrics row */}
          <div className="mt-2.5 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-lg bg-white/65 px-3 py-2 dark:bg-slate-950/40">
              <span className="opacity-75">Offer vs Floor Difference: </span>
              <strong className="font-mono">
                {calc.offerGap !== null
                  ? `${calc.offerGap >= 0 ? '+' : ''}${formatCurrency(
                      calc.offerGap
                    )}`
                  : '—'}
              </strong>
            </div>
            <div className="rounded-lg bg-white/65 px-3 py-2 dark:bg-slate-950/40">
              <span className="opacity-75">
                Target Floor / Cost Floor:{' '}
              </span>
              <strong className="font-mono">
                {formatCurrency(calc.carrierTargetFloor)} /{' '}
                {formatCurrency(calc.costBasedFloor)}
              </strong>
            </div>
            <div className="rounded-lg bg-white/65 px-3 py-2 dark:bg-slate-950/40">
              <span className="opacity-75">
                Lumper Reimb. (Excluded):{' '}
              </span>
              <strong className="font-mono">
                {formatCurrency(calc.lumperReimbursementExcluded)}
              </strong>
            </div>
          </div>

          {/* Market Benchmark Summary */}
          <div className="mt-2.5 rounded-lg bg-white/65 px-3 py-2 text-xs dark:bg-slate-950/40">
            {calc.hasMarketBenchmark ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>
                    Manual Market Reference ({draft.rate.marketSource}
                    {draft.rate.marketCheckedAt
                      ? ` • ${draft.rate.marketCheckedAt}`
                      : ''}
                    ):
                  </strong>{' '}
                  Low{' '}
                  {formatRatePerMile(draft.rate.marketLowPerLoadedMile)}{' '}
                  ({formatCurrency(calc.marketLowTotal)}) • Avg{' '}
                  {formatRatePerMile(draft.rate.marketAvgPerLoadedMile)}{' '}
                  ({formatCurrency(calc.marketAvgTotal)}) • High{' '}
                  {formatRatePerMile(draft.rate.marketHighPerLoadedMile)}{' '}
                  ({formatCurrency(calc.marketHighTotal)})
                </span>
                <span className="text-[11px] opacity-75">
                  Equipment: {EQUIPMENT_LABELS[draft.loadBasics.equipmentRequired]}
                </span>
              </div>
            ) : (
              <span className="font-medium opacity-80">
                No market benchmark entered. Enter rates manually from DAT or Truckstop for the same equipment type and lane.
              </span>
            )}
          </div>

          <p className="mt-2.5 text-[11px] leading-relaxed opacity-85">
            Market reference is a guide, not a guaranteed rate. The carrier&apos;s actual costs, equipment, timing, deadhead and route requirements matter.
          </p>

          {calc.warnings.length > 0 && (
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[11px] font-medium">
              {calc.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
        </div>

        {/* Inputs: Offer & Carrier Revenue */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
              <DollarSign className="h-4 w-4 text-blue-600" />
              1. Broker Offer &amp; Pass-Throughs
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel
                  label="Broker Offered Base Rate ($)"
                  required
                  htmlFor="rate-base"
                />
                <input
                  id="rate-base"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={draft.rate.brokerBaseRate ?? ''}
                  onChange={(e) =>
                    updateRate(
                      'brokerBaseRate',
                      parseNumericInput(e.target.value)
                    )
                  }
                  placeholder="0.00"
                  className={inputClassName}
                />
              </div>

              <div>
                <FieldLabel
                  label="Is the Rate All-In?"
                  hint={TECHNICAL_TERM_HINTS.allIn}
                />
                <SegmentedControl<'yes' | 'no' | 'unknown'>
                  value={draft.rate.isAllIn}
                  onChange={(v) => updateRate('isAllIn', v)}
                  name="Is rate all-in"
                  options={[
                    { value: 'yes', label: 'Yes' },
                    { value: 'no', label: 'No' },
                    { value: 'unknown', label: 'Unknown' },
                  ]}
                />
              </div>

              <div>
                <FieldLabel
                  label="Confirmed Additional Carrier Pay ($)"
                  hint="Guaranteed carrier pay only; exclude reimbursements"
                  htmlFor="rate-additional"
                />
                <input
                  id="rate-additional"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={draft.rate.confirmedAdditionalCarrierPay ?? ''}
                  onChange={(e) =>
                    updateRate(
                      'confirmedAdditionalCarrierPay',
                      parseNumericInput(e.target.value)
                    )
                  }
                  placeholder="0.00"
                  className={inputClassName}
                />
              </div>

              <div>
                <FieldLabel
                  label="Lumper Reimbursement ($)"
                  hint="Shown separately — NOT added to carrier revenue"
                  htmlFor="rate-lumper"
                />
                <input
                  id="rate-lumper"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={draft.rate.lumperReimbursement ?? ''}
                  onChange={(e) =>
                    updateRate(
                      'lumperReimbursement',
                      parseNumericInput(e.target.value)
                    )
                  }
                  placeholder="0.00"
                  className={inputClassName}
                />
              </div>
            </div>

            <MoreDetailsAccordion title="Optional linehaul / fuel surcharge breakout">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <FieldLabel
                    label="Linehaul ($)"
                    hint={TECHNICAL_TERM_HINTS.linehaul}
                    htmlFor="rate-linehaul"
                  />
                  <input
                    id="rate-linehaul"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    value={draft.rate.linehaul ?? ''}
                    onChange={(e) =>
                      updateRate('linehaul', parseNumericInput(e.target.value))
                    }
                    placeholder="0.00"
                    className={inputClassName}
                  />
                </div>
                <div>
                  <FieldLabel label="Fuel Surcharge ($)" htmlFor="rate-fsc" />
                  <input
                    id="rate-fsc"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    value={draft.rate.fuelSurcharge ?? ''}
                    onChange={(e) =>
                      updateRate(
                        'fuelSurcharge',
                        parseNumericInput(e.target.value)
                      )
                    }
                    placeholder="0.00"
                    className={inputClassName}
                  />
                </div>
              </div>
              {brokenOutSum > 0 && (
                <div className="mt-2 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>Linehaul + FSC = {formatCurrency(brokenOutSum)}</span>
                  <button
                    type="button"
                    onClick={() => updateRate('brokerBaseRate', brokenOutSum)}
                    className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Apply to Offered Base Rate
                  </button>
                </div>
              )}
            </MoreDetailsAccordion>
          </div>

          {/* Carrier Target & Cost Floor */}
          <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                2. Carrier Target &amp; Operating Floor
              </h3>
              {activeTruck && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Loaded from {activeTruck.truckLabel}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel
                  label="Carrier Min Target ($/Total Mile)"
                  required
                  htmlFor="rate-target"
                />
                <input
                  id="rate-target"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={draft.rate.carrierMinTargetPerTotalMile ?? ''}
                  onChange={(e) =>
                    updateRate(
                      'carrierMinTargetPerTotalMile',
                      parseNumericInput(e.target.value)
                    )
                  }
                  placeholder="e.g., 2.35"
                  className={inputClassName}
                />
              </div>

              <div>
                <FieldLabel
                  label="Negotiation Buffer (%)"
                  hint="User setting — not a market rule"
                  htmlFor="rate-buffer"
                />
                <input
                  id="rate-buffer"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.5"
                  value={draft.rate.negotiationBufferPercent ?? ''}
                  onChange={(e) =>
                    updateRate(
                      'negotiationBufferPercent',
                      parseNumericInput(e.target.value)
                    )
                  }
                  placeholder="5"
                  className={inputClassName}
                />
              </div>

              <div>
                <FieldLabel
                  label="Operating Cost ($/Mile) — Optional"
                  htmlFor="rate-cost"
                />
                <input
                  id="rate-cost"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={draft.rate.operatingCostPerMile ?? ''}
                  onChange={(e) =>
                    updateRate(
                      'operatingCostPerMile',
                      parseNumericInput(e.target.value)
                    )
                  }
                  placeholder="e.g., 1.65"
                  className={inputClassName}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel
                    label="Fixed Expenses ($)"
                    hint="Tolls, parking"
                    htmlFor="rate-fixed"
                  />
                  <input
                    id="rate-fixed"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="1"
                    value={draft.rate.fixedTripExpenses ?? ''}
                    onChange={(e) =>
                      updateRate(
                        'fixedTripExpenses',
                        parseNumericInput(e.target.value)
                      )
                    }
                    placeholder="0"
                    className={inputClassName}
                  />
                </div>
                <div>
                  <FieldLabel
                    label="Desired Margin (%)"
                    hint="Must be < 100%"
                    htmlFor="rate-margin"
                  />
                  <input
                    id="rate-margin"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={99}
                    step="0.5"
                    value={draft.rate.desiredMarginPercent ?? ''}
                    onChange={(e) =>
                      updateRate(
                        'desiredMarginPercent',
                        parseNumericInput(e.target.value)
                      )
                    }
                    placeholder="15"
                    className={inputClassName}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Manual Market Rate Benchmark */}
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                3. Manual Market Benchmark ($/Loaded Mile)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Entered manually from your licensed DAT or Truckstop tool for the same equipment type ({EQUIPMENT_LABELS[draft.loadBasics.equipmentRequired]}) and lane.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <FieldLabel label="Market Low ($/mi)" htmlFor="mkt-low" />
              <input
                id="mkt-low"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                value={draft.rate.marketLowPerLoadedMile ?? ''}
                onChange={(e) =>
                  updateRate(
                    'marketLowPerLoadedMile',
                    parseNumericInput(e.target.value)
                  )
                }
                placeholder="0.00"
                className={inputClassName}
              />
            </div>
            <div>
              <FieldLabel label="Market Average ($/mi)" htmlFor="mkt-avg" />
              <input
                id="mkt-avg"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                value={draft.rate.marketAvgPerLoadedMile ?? ''}
                onChange={(e) =>
                  updateRate(
                    'marketAvgPerLoadedMile',
                    parseNumericInput(e.target.value)
                  )
                }
                placeholder="0.00"
                className={inputClassName}
              />
            </div>
            <div>
              <FieldLabel label="Market High ($/mi)" htmlFor="mkt-high" />
              <input
                id="mkt-high"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                value={draft.rate.marketHighPerLoadedMile ?? ''}
                onChange={(e) =>
                  updateRate(
                    'marketHighPerLoadedMile',
                    parseNumericInput(e.target.value)
                  )
                }
                placeholder="0.00"
                className={inputClassName}
              />
            </div>
            <div>
              <FieldLabel label="Market Source" htmlFor="mkt-source" />
              <select
                id="mkt-source"
                value={draft.rate.marketSource}
                onChange={(e) =>
                  updateRate('marketSource', e.target.value as MarketSource)
                }
                className={inputClassName}
              >
                <option value="DAT">DAT (Manual Entry)</option>
                <option value="Truckstop">Truckstop (Manual Entry)</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <FieldLabel label="Checked Date/Time" htmlFor="mkt-time" />
              <input
                id="mkt-time"
                type="text"
                value={draft.rate.marketCheckedAt}
                onChange={(e) => updateRate('marketCheckedAt', e.target.value)}
                placeholder="e.g., 12/10 2:35 PM"
                className={inputClassName}
              />
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Booking Approval Checklist */}
      <SectionCard
        title="Before booking — all must be checked"
        subtitle="LoadCall Desk never auto-books, signs rate confirmations, or contacts brokers."
        rightSlot={
          <ClipboardCheck className="h-5 w-5 text-blue-600 dark:text-blue-400" />
        }
      >
        <div
          role="status"
          className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 ${bookingStatusStyles}`}
        >
          <div className="flex items-center gap-2 text-sm font-extrabold">
            {bookingEval.state === 'not_ready' && (
              <AlertCircle className="h-5 w-5 shrink-0" />
            )}
            {bookingEval.state === 'ready_for_carrier_approval' && (
              <AlertTriangle className="h-5 w-5 shrink-0" />
            )}
            {bookingEval.state === 'approved_by_carrier' && (
              <CheckCircle2 className="h-5 w-5 shrink-0" />
            )}
            <span>{bookingEval.statusLabel}</span>
          </div>

          {bookingEval.missingCriticalFields.length > 0 && (
            <span className="text-xs font-semibold">
              {bookingEval.missingCriticalFields.length} critical field
              {bookingEval.missingCriticalFields.length === 1 ? '' : 's'}{' '}
              missing
            </span>
          )}
        </div>

        {bookingEval.missingCriticalFields.length > 0 && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50/60 p-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
            <div className="font-bold">Critical missing information:</div>
            <ul className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2">
              {bookingEval.missingCriticalFields.map((item) => (
                <li key={item.id}>
                  • <strong>{item.section}:</strong> {item.label}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          {BOOKING_CHECKLIST_ITEMS.map((item) => {
            const checked = draft.bookingChecklist[item.key];
            const isCarrierStep = item.group === 'carrier_ratecon';
            return (
              <label
                key={item.key}
                className={`flex min-h-[42px] cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-xs transition-colors ${
                  checked
                    ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-100'
                    : isCarrierStep
                    ? 'border-blue-200 bg-blue-50/40 text-slate-900 dark:border-blue-900/50 dark:bg-blue-950/20 dark:text-slate-100'
                    : 'border-slate-200 bg-slate-50/60 text-slate-800 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-200'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => toggleChecklist(item.key, e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span className="font-medium leading-snug">{item.label}</span>
              </label>
            );
          })}
        </div>

        {/* Manual Booked Marker (Never Automatic) */}
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Manual Booked Record (Dispatcher Sign-off Only)
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Available only after carrier approval and verified signed rate confirmation are checked above. This records your manual status locally — it never contacts the broker or signs anything.
              </p>
            </div>
            <label
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold ${
                bookingEval.canMarkBookedManually
                  ? 'cursor-pointer border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200'
                  : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-600'
              }`}
            >
              <input
                type="checkbox"
                disabled={!bookingEval.canMarkBookedManually}
                checked={draft.bookingChecklist.manuallyMarkedBooked}
                onChange={(e) => handleManualBookedToggle(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600"
              />
              <span>
                {draft.bookingChecklist.manuallyMarkedBooked
                  ? `Manually Marked Booked (${draft.bookingChecklist.manuallyBookedAt})`
                  : 'Mark Manually Booked (Carrier Accepted + Signed Rate Con)'}
              </span>
            </label>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
