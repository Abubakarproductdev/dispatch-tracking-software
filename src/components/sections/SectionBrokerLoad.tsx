'use client';

import React from 'react';
import { ExternalLink, ShieldCheck, CheckSquare } from 'lucide-react';
import type { EquipmentType, LoadDraft, LoadType } from '@/types/load';
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import {
  FieldLabel,
  SegmentedControl,
  SectionCard,
  TriStateToggle,
  inputClassName,
  parseNumericInput,
  preventEnterSubmit,
} from '@/components/ui/Controls';

interface SectionBrokerLoadProps {
  draft: LoadDraft;
  onUpdateDraft: (updater: (prev: LoadDraft) => LoadDraft) => void;
}

const FIRST_QUESTIONS: Array<{
  key: keyof LoadDraft['firstQuestions'];
  label: string;
}> = [
  { key: 'loadStillAvailable', label: 'Is the load still available?' },
  {
    key: 'pickupTimeCorrect',
    label: 'Is the posted pickup date/time still correct?',
  },
  {
    key: 'deliveryTimeCorrect',
    label: 'Is the posted delivery date/time still correct?',
  },
  {
    key: 'correctEquipment',
    label: 'Is this the correct equipment for our truck?',
  },
  {
    key: 'postedRateAvailable',
    label: 'Is the posted rate still available?',
  },
];

export function SectionBrokerLoad({
  draft,
  onUpdateDraft,
}: SectionBrokerLoadProps) {
  const updateBroker = <K extends keyof LoadDraft['broker']>(
    field: K,
    value: LoadDraft['broker'][K]
  ) => {
    onUpdateDraft((prev) => ({
      ...prev,
      broker: { ...prev.broker, [field]: value },
    }));
  };

  const updateLoadBasics = <K extends keyof LoadDraft['loadBasics']>(
    field: K,
    value: LoadDraft['loadBasics'][K]
  ) => {
    onUpdateDraft((prev) => ({
      ...prev,
      loadBasics: { ...prev.loadBasics, [field]: value },
    }));
  };

  const answeredFirstQuestions = FIRST_QUESTIONS.filter(
    (q) => draft.firstQuestions[q.key]
  ).length;

  return (
    <div className="space-y-4" onKeyDown={preventEnterSubmit}>
      {/* First questions to ask */}
      <SectionCard
        title="First Questions to Ask on the Call"
        subtitle="Confirm these five points right away before spending time on details."
        rightSlot={
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <CheckSquare className="h-3.5 w-3.5 text-blue-600" />
            {answeredFirstQuestions} / {FIRST_QUESTIONS.length} asked
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {FIRST_QUESTIONS.map((q) => {
            const checked = draft.firstQuestions[q.key];
            return (
              <label
                key={q.key}
                className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors ${
                  checked
                    ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-100'
                    : 'border-slate-200 bg-slate-50/60 text-slate-800 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-200 dark:hover:bg-slate-800/60'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      firstQuestions: {
                        ...prev.firstQuestions,
                        [q.key]: e.target.checked,
                      },
                    }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span className="font-medium">{q.label}</span>
              </label>
            );
          })}
        </div>
      </SectionCard>

      {/* Broker Details */}
      <SectionCard
        title="Broker Details & Authority Check"
        subtitle="Broker company name and manual verification are required before booking."
        rightSlot={
          <a
            href="https://li-public.fmcsa.dot.gov/LIVIEW/pkg_menu.prc_menu"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60"
          >
            <span>Open FMCSA company search</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <FieldLabel
              label="Broker Company Name"
              required
              htmlFor="broker-company"
            />
            <input
              id="broker-company"
              type="text"
              value={draft.broker.companyName}
              onChange={(e) => updateBroker('companyName', e.target.value)}
              placeholder="e.g., TQL / CH Robinson / Apex Logistics"
              className={inputClassName}
            />
          </div>

          <div>
            <FieldLabel label="Broker Contact Name" htmlFor="broker-contact" />
            <input
              id="broker-contact"
              type="text"
              value={draft.broker.contactName}
              onChange={(e) => updateBroker('contactName', e.target.value)}
              placeholder="Rep full name"
              className={inputClassName}
            />
          </div>

          <div>
            <FieldLabel label="Load ID / Reference #" htmlFor="broker-load-id" />
            <input
              id="broker-load-id"
              type="text"
              value={draft.broker.loadId}
              onChange={(e) => updateBroker('loadId', e.target.value)}
              placeholder="Posting or ref #"
              className={inputClassName}
            />
          </div>

          <div>
            <FieldLabel label="Broker Phone" htmlFor="broker-phone" />
            <input
              id="broker-phone"
              type="tel"
              value={draft.broker.phone}
              onChange={(e) => updateBroker('phone', e.target.value)}
              placeholder="(555) 123-4567"
              className={inputClassName}
            />
          </div>

          <div>
            <FieldLabel label="Broker Email" htmlFor="broker-email" />
            <input
              id="broker-email"
              type="email"
              value={draft.broker.email}
              onChange={(e) => updateBroker('email', e.target.value)}
              placeholder="dispatch@broker.com"
              className={inputClassName}
            />
          </div>

          <div>
            <FieldLabel label="Broker MC # / Broker ID" htmlFor="broker-mc" />
            <input
              id="broker-mc"
              type="text"
              value={draft.broker.mcNumber}
              onChange={(e) => updateBroker('mcNumber', e.target.value)}
              placeholder="MC-123456"
              className={inputClassName}
            />
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-950/60">
          <label className="flex cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              checked={draft.broker.verified}
              onChange={(e) => updateBroker('verified', e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
              <ShieldCheck className="h-4 w-4 text-blue-600" />
              Broker company verified manually?
            </span>
          </label>
          <div className="sm:w-72">
            <input
              type="text"
              value={draft.broker.verificationSourceDate}
              onChange={(e) =>
                updateBroker('verificationSourceDate', e.target.value)
              }
              placeholder="Source & date (e.g., FMCSA 12/10/26)"
              className={inputClassName}
            />
          </div>
        </div>
        <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
          Note: &ldquo;Open FMCSA company search&rdquo; opens the official FMCSA Licensing &amp; Insurance lookup in a new tab. LoadCall Desk does not automatically verify broker authority or credit.
        </p>
      </SectionCard>

      {/* Load Basics */}
      <SectionCard
        title="Load Basics & Equipment"
        subtitle="Equipment selection controls which truck warnings and loading questions appear."
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <FieldLabel label="Load Type" />
            <SegmentedControl<LoadType>
              value={draft.loadBasics.loadType}
              onChange={(val) => updateLoadBasics('loadType', val)}
              name="Load type"
              options={[
                { value: 'full', label: 'Full' },
                { value: 'partial', label: 'Partial' },
                { value: 'ltl', label: 'LTL' },
                { value: 'not_sure', label: 'Not sure' },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel label="Equipment Required" htmlFor="load-equipment" />
              <select
                id="load-equipment"
                value={draft.loadBasics.equipmentRequired}
                onChange={(e) =>
                  updateLoadBasics(
                    'equipmentRequired',
                    e.target.value as EquipmentType
                  )
                }
                className={inputClassName}
              >
                {(Object.keys(EQUIPMENT_LABELS) as EquipmentType[]).map((key) => (
                  <option key={key} value={key}>
                    {EQUIPMENT_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <FieldLabel
                label="Required Length (ft)"
                htmlFor="load-length-ft"
              />
              <input
                id="load-length-ft"
                type="number"
                inputMode="numeric"
                min={0}
                value={draft.loadBasics.requiredLengthFeet ?? ''}
                onChange={(e) =>
                  updateLoadBasics(
                    'requiredLengthFeet',
                    parseNumericInput(e.target.value)
                  )
                }
                placeholder="e.g., 24 or 53"
                className={inputClassName}
              />
            </div>
          </div>
        </div>

        {/* Reefer Temperature Range (only shown for reefer) */}
        {draft.loadBasics.equipmentRequired === 'reefer' && (
          <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900/60 dark:bg-blue-950/30">
            <div className="mb-2 text-xs font-bold uppercase tracking-wide text-blue-900 dark:text-blue-200">
              Reefer Temperature Requirements
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <FieldLabel label="Min Temp (°F)" htmlFor="reefer-min" />
                <input
                  id="reefer-min"
                  type="number"
                  inputMode="numeric"
                  value={draft.loadBasics.reeferTempMinF ?? ''}
                  onChange={(e) =>
                    updateLoadBasics(
                      'reeferTempMinF',
                      parseNumericInput(e.target.value)
                    )
                  }
                  placeholder="e.g., -10 or 34"
                  className={inputClassName}
                />
              </div>
              <div>
                <FieldLabel label="Max Temp (°F)" htmlFor="reefer-max" />
                <input
                  id="reefer-max"
                  type="number"
                  inputMode="numeric"
                  value={draft.loadBasics.reeferTempMaxF ?? ''}
                  onChange={(e) =>
                    updateLoadBasics(
                      'reeferTempMaxF',
                      parseNumericInput(e.target.value)
                    )
                  }
                  placeholder="e.g., 38"
                  className={inputClassName}
                />
              </div>
              <div>
                <FieldLabel label="Run Mode" />
                <SegmentedControl<'continuous' | 'cycle' | 'unknown'>
                  value={draft.loadBasics.reeferMode}
                  onChange={(val) => updateLoadBasics('reeferMode', val)}
                  name="Reefer mode"
                  options={[
                    { value: 'continuous', label: 'Continuous' },
                    { value: 'cycle', label: 'Start/Stop' },
                    { value: 'unknown', label: 'Unknown' },
                  ]}
                />
              </div>
            </div>
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TriStateToggle
            label="Hazmat?"
            hint="Confirm placards & endorsement required"
            value={draft.loadBasics.hazmat}
            onChange={(val) => updateLoadBasics('hazmat', val)}
          />
          <TriStateToggle
            label="High-value or special cargo?"
            hint="Ask if cargo exceeds $100k or needs extra security"
            value={draft.loadBasics.highValueOrSpecial}
            onChange={(val) => updateLoadBasics('highValueOrSpecial', val)}
          />
        </div>
      </SectionCard>
    </div>
  );
}
