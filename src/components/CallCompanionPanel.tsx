'use client';

import React, { useState } from 'react';
import {
  Check,
  Copy,
  MessageSquareText,
  PhoneCall,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import type { LoadDraft, TruckProfile } from '@/types/load';
import type { RateCalculationResult } from '@/lib/calculations';
import { formatCurrency, formatRatePerMile } from '@/lib/calculations';
import {
  getMissingQuestions,
  type BookingEvaluation,
} from '@/lib/bookingStatus';
import {
  buildLoadSummaryText,
  buildMissingQuestionsText,
  buildNegotiationAskText,
  buildOpeningScript,
} from '@/lib/callScript';

interface CallCompanionPanelProps {
  draft: LoadDraft;
  calc: RateCalculationResult;
  bookingEval: BookingEvaluation;
  activeTruck: TruckProfile | null;
  onUpdateNotes: (notes: string) => void;
  onJumpToSection: (tab: number) => void;
}

type CopyKey = 'opening' | 'missing' | 'summary' | 'ask';

export function CallCompanionPanel({
  draft,
  calc,
  bookingEval,
  activeTruck,
  onUpdateNotes,
  onJumpToSection,
}: CallCompanionPanelProps) {
  const [copiedKey, setCopiedKey] = useState<CopyKey | null>(null);

  const openingScript = buildOpeningScript(draft, activeTruck);
  const missingQuestions = getMissingQuestions(draft);
  const missingText = buildMissingQuestionsText(draft);
  const askText = buildNegotiationAskText(draft, calc, activeTruck);
  const summaryText = buildLoadSummaryText(draft, calc, activeTruck);

  const handleCopy = async (key: CopyKey, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      // Fallback for restricted clipboard contexts
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    }
  };

  const statusPillClass = {
    not_ready:
      'border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200',
    ready_for_carrier_approval:
      'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
    approved_by_carrier:
      'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
  }[bookingEval.state];

  return (
    <aside className="no-print space-y-4">
      {/* Live Rate & Booking Snapshot */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Live Call Snapshot
          </h2>
          <button
            type="button"
            onClick={() => onJumpToSection(3)}
            className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
          >
            Open Calculator
          </button>
        </div>

        <div
          className={`mt-2.5 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold ${statusPillClass}`}
        >
          {bookingEval.state === 'not_ready' && (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          {bookingEval.state === 'ready_for_carrier_approval' && (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          {bookingEval.state === 'approved_by_carrier' && (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{bookingEval.statusLabel}</span>
        </div>

        {draft.bookingChecklist.manuallyMarkedBooked && (
          <div className="mt-2 rounded-lg border border-emerald-400 bg-emerald-100/80 px-3 py-1.5 text-xs font-bold text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200">
            Manually Marked Booked — {draft.bookingChecklist.manuallyBookedAt}
          </div>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-950">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Broker Offer
            </div>
            <div className="mt-0.5 font-mono text-base font-extrabold text-slate-900 dark:text-white">
              {calc.hasOffer ? formatCurrency(calc.carrierRevenue) : '—'}
            </div>
            <div className="text-[10px] text-slate-500">
              {formatRatePerMile(calc.effectiveRateAllMiles)} all mi
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-950">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Suggested Ask
            </div>
            <div className="mt-0.5 font-mono text-base font-extrabold text-blue-600 dark:text-blue-400">
              {formatCurrency(calc.recommendedOpeningAsk)}
            </div>
            <div className="text-[10px] text-slate-500">
              Floor: {formatCurrency(calc.minimumRateToAccept)}
            </div>
          </div>
        </div>

        <div className="mt-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          {calc.resultLabel}
        </div>
        <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
          Carrier approval required before booking.
        </div>
      </div>

      {/* Dynamic Broker Call Script */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <PhoneCall className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Dynamic Broker Call Script
          </h2>
        </div>

        <div className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
          &ldquo;{openingScript}&rdquo;
        </div>

        {/* 4 Copy Buttons */}
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
          <button
            type="button"
            onClick={() => handleCopy('opening', openingScript)}
            className="inline-flex min-h-[36px] items-center justify-between rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <span>Copy opening script</span>
            {copiedKey === 'opening' ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <Check className="h-3.5 w-3.5" /> Copied
              </span>
            ) : (
              <Copy className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => handleCopy('missing', missingText)}
            className="inline-flex min-h-[36px] items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200 dark:hover:bg-blue-900/60"
          >
            <span>
              Copy missing questions only ({missingQuestions.length})
            </span>
            {copiedKey === 'missing' ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <Check className="h-3.5 w-3.5" /> Copied
              </span>
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => handleCopy('ask', askText)}
            className="inline-flex min-h-[36px] items-center justify-between rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <span>Copy negotiation ask</span>
            {copiedKey === 'ask' ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <Check className="h-3.5 w-3.5" /> Copied
              </span>
            ) : (
              <Copy className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => handleCopy('summary', summaryText)}
            className="inline-flex min-h-[36px] items-center justify-between rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <span>Copy load summary</span>
            {copiedKey === 'summary' ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <Check className="h-3.5 w-3.5" /> Copied
              </span>
            ) : (
              <Copy className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>
        </div>

        {/* Preview of Missing Questions */}
        <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Unanswered Questions ({missingQuestions.length})
            </span>
          </div>
          {missingQuestions.length === 0 ? (
            <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              All key broker call questions are filled in.
            </div>
          ) : (
            <ul className="max-h-48 space-y-1.5 overflow-y-auto pr-1 text-xs text-slate-700 dark:text-slate-300">
              {missingQuestions.slice(0, 8).map((q, idx) => (
                <li
                  key={q.id}
                  className="rounded-md bg-slate-50 px-2.5 py-1.5 dark:bg-slate-950"
                >
                  <span className="font-semibold text-blue-600 dark:text-blue-400">
                    {idx + 1}.{' '}
                  </span>
                  {q.brokerQuestion}
                </li>
              ))}
              {missingQuestions.length > 8 && (
                <li className="text-[11px] text-slate-500">
                  + {missingQuestions.length - 8} more (click &ldquo;Copy missing questions only&rdquo; for full list)
                </li>
              )}
            </ul>
          )}
        </div>
      </div>

      {/* Live Call Notes */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-2 flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-slate-500" />
          <label
            htmlFor="live-call-notes"
            className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200"
          >
            Load Call Notes
          </label>
        </div>
        <textarea
          id="live-call-notes"
          rows={4}
          value={draft.callNotes}
          onChange={(e) => onUpdateNotes(e.target.value)}
          placeholder="Jot down quick broker quotes, callback extensions, or carrier feedback..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />
      </div>
    </aside>
  );
}
