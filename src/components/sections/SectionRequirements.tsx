'use client';

import React from 'react';
import { AlertTriangle, FileCheck2, Radio } from 'lucide-react';
import type {
  AccessorialItem,
  AccessorialKey,
  LoadDraft,
  LumperPayer,
  LumperReimburse,
  TruckProfile,
} from '@/types/load';
import {
  ACCESSORIAL_DEFINITIONS,
  EQUIPMENT_LABELS,
  TECHNICAL_TERM_HINTS,
} from '@/lib/defaults';
import {
  FieldLabel,
  MoreDetailsAccordion,
  SegmentedControl,
  SectionCard,
  TriStateToggle,
  inputClassName,
  parseNumericInput,
  preventEnterSubmit,
} from '@/components/ui/Controls';

interface SectionRequirementsProps {
  draft: LoadDraft;
  activeTruck: TruckProfile | null;
  onUpdateDraft: (updater: (prev: LoadDraft) => LoadDraft) => void;
}

export function SectionRequirements({
  draft,
  activeTruck,
  onUpdateDraft,
}: SectionRequirementsProps) {
  const effectiveEquipment = draft.loadBasics.equipmentRequired;
  const isBoxOrVan =
    effectiveEquipment === 'box_truck' || effectiveEquipment === 'sprinter_van';
  const isOpenDeck =
    effectiveEquipment === 'flatbed' || effectiveEquipment === 'step_deck';
  const isReefer = effectiveEquipment === 'reefer';

  const updateLoading = <K extends keyof LoadDraft['loadingChecklist']>(
    field: K,
    value: LoadDraft['loadingChecklist'][K]
  ) => {
    onUpdateDraft((prev) => ({
      ...prev,
      loadingChecklist: { ...prev.loadingChecklist, [field]: value },
    }));
  };

  const updateLumper = <K extends keyof LoadDraft['lumper']>(
    field: K,
    value: LoadDraft['lumper'][K]
  ) => {
    onUpdateDraft((prev) => ({
      ...prev,
      lumper: { ...prev.lumper, [field]: value },
    }));
  };

  const updateAccessorial = <K extends keyof AccessorialItem>(
    key: AccessorialKey,
    field: K,
    value: AccessorialItem[K]
  ) => {
    onUpdateDraft((prev) => ({
      ...prev,
      accessorials: {
        ...prev.accessorials,
        [key]: {
          ...prev.accessorials[key],
          [field]: value,
        },
      },
    }));
  };

  const updateTracking = <K extends keyof LoadDraft['tracking']>(
    field: K,
    value: LoadDraft['tracking'][K]
  ) => {
    onUpdateDraft((prev) => ({
      ...prev,
      tracking: { ...prev.tracking, [field]: value },
    }));
  };

  const visibleAccessorials = ACCESSORIAL_DEFINITIONS.filter(
    (def) => !def.flatbedSpecific || isOpenDeck
  );

  return (
    <div className="space-y-4" onKeyDown={preventEnterSubmit}>
      {/* Loading / Unloading Checklist */}
      <SectionCard
        title="Loading, Unloading & Equipment Checklist"
        subtitle={`Tailored to ${EQUIPMENT_LABELS[effectiveEquipment]}${
          activeTruck ? ` (Active truck: ${activeTruck.truckLabel})` : ''
        }.`}
        rightSlot={
          <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
            Equipment: {EQUIPMENT_LABELS[effectiveEquipment]}
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
          <TriStateToggle
            label="Loading dock available (Shipper)?"
            value={draft.loadingChecklist.loadingDockAvailable}
            onChange={(v) => updateLoading('loadingDockAvailable', v)}
          />
          <TriStateToggle
            label="Unloading dock available (Receiver)?"
            value={draft.loadingChecklist.unloadingDockAvailable}
            onChange={(v) => updateLoading('unloadingDockAvailable', v)}
          />

          {isBoxOrVan && (
            <>
              <TriStateToggle
                label="Liftgate required?"
                hint="Critical for box trucks at non-dock locations"
                value={draft.loadingChecklist.liftgateRequired}
                onChange={(v) => updateLoading('liftgateRequired', v)}
              />
              <TriStateToggle
                label="Pallet jack required?"
                hint="Needed when driver moves pallets inside truck or to tailgate"
                value={draft.loadingChecklist.palletJackRequired}
                onChange={(v) => updateLoading('palletJackRequired', v)}
              />
            </>
          )}

          {isOpenDeck && (
            <>
              <TriStateToggle
                label="Tarps required?"
                hint="Confirm 4ft, 6ft, or 8ft lumber/steel tarps"
                value={draft.loadingChecklist.tarpsRequired}
                onChange={(v) => updateLoading('tarpsRequired', v)}
              />
              <TriStateToggle
                label="Chains / binders required?"
                value={draft.loadingChecklist.chainsOrBindersRequired}
                onChange={(v) => updateLoading('chainsOrBindersRequired', v)}
              />
              <TriStateToggle
                label="Edge / corner protectors required?"
                value={draft.loadingChecklist.edgeProtectorsRequired}
                onChange={(v) => updateLoading('edgeProtectorsRequired', v)}
              />
            </>
          )}

          <TriStateToggle
            label="Driver assist required?"
            value={draft.loadingChecklist.driverAssistRequired}
            onChange={(v) => updateLoading('driverAssistRequired', v)}
          />
          <TriStateToggle
            label="Driver must load or unload?"
            value={draft.loadingChecklist.driverMustLoadUnload}
            onChange={(v) => updateLoading('driverMustLoadUnload', v)}
          />
          <TriStateToggle
            label="Straps / load bars required?"
            value={draft.loadingChecklist.strapsOrLoadBarsRequired}
            onChange={(v) => updateLoading('strapsOrLoadBarsRequired', v)}
          />

          {!isOpenDeck && (
            <TriStateToggle
              label="Seal required?"
              hint="Shipper-applied seal & seal number on BOL"
              value={draft.loadingChecklist.sealRequired}
              onChange={(v) => updateLoading('sealRequired', v)}
            />
          )}

          {(effectiveEquipment === 'dry_van' || isReefer) && (
            <>
              <TriStateToggle
                label="Pallet exchange required?"
                value={draft.loadingChecklist.palletExchangeRequired}
                onChange={(v) => updateLoading('palletExchangeRequired', v)}
              />
              <TriStateToggle
                label={
                  isReefer
                    ? 'Trailer washout / food-grade clean required?'
                    : 'Clean / swept / odor-free trailer required?'
                }
                value={draft.loadingChecklist.washoutRequired}
                onChange={(v) => updateLoading('washoutRequired', v)}
              />
            </>
          )}
        </div>

        <MoreDetailsAccordion title="More details (Additional equipment questions & PPE / site rules)">
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            {!isBoxOrVan && (
              <>
                <TriStateToggle
                  label="Liftgate required?"
                  value={draft.loadingChecklist.liftgateRequired}
                  onChange={(v) => updateLoading('liftgateRequired', v)}
                />
                <TriStateToggle
                  label="Pallet jack required?"
                  value={draft.loadingChecklist.palletJackRequired}
                  onChange={(v) => updateLoading('palletJackRequired', v)}
                />
              </>
            )}
            {effectiveEquipment !== 'dry_van' && !isReefer && (
              <>
                <TriStateToggle
                  label="Pallet exchange required?"
                  value={draft.loadingChecklist.palletExchangeRequired}
                  onChange={(v) => updateLoading('palletExchangeRequired', v)}
                />
                <TriStateToggle
                  label="Washout / clean trailer required?"
                  value={draft.loadingChecklist.washoutRequired}
                  onChange={(v) => updateLoading('washoutRequired', v)}
                />
              </>
            )}
            {isOpenDeck && (
              <TriStateToggle
                label="Seal required?"
                value={draft.loadingChecklist.sealRequired}
                onChange={(v) => updateLoading('sealRequired', v)}
              />
            )}
          </div>
          <div className="mt-3">
            <FieldLabel
              label="Special PPE / Site Safety Rules"
              htmlFor="ppe-rules"
            />
            <input
              id="ppe-rules"
              type="text"
              value={draft.loadingChecklist.ppeAndSiteRules}
              onChange={(e) =>
                updateLoading('ppeAndSiteRules', e.target.value)
              }
              placeholder="e.g., Hard hat, safety vest, steel-toe boots, TWIC card, no pets"
              className={inputClassName}
            />
          </div>
        </MoreDetailsAccordion>
      </SectionCard>

      {/* Lumper Fee Dedicated Panel */}
      <SectionCard
        title="Lumper Fee"
        subtitle={TECHNICAL_TERM_HINTS.lumper}
      >
        <div
          role="note"
          className="mb-4 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="font-medium leading-relaxed">
            Do not assume a lumper fee is included in the load rate. Confirm who pays, the amount/limit, approval method, and receipt requirement. Keep reimbursement separate from linehaul revenue.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <FieldLabel label="Lumper Fee Expected?" />
            <SegmentedControl<'yes' | 'no' | 'unknown'>
              value={draft.lumper.expected}
              onChange={(v) => updateLumper('expected', v)}
              name="Lumper expected"
              options={[
                { value: 'yes', label: 'Yes' },
                { value: 'no', label: 'No' },
                { value: 'unknown', label: 'Unknown' },
              ]}
            />
          </div>

          <div>
            <FieldLabel label="Estimated Lumper Amount ($)" htmlFor="lumper-amt" />
            <input
              id="lumper-amt"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={draft.lumper.estimatedAmount ?? ''}
              onChange={(e) =>
                updateLumper(
                  'estimatedAmount',
                  parseNumericInput(e.target.value)
                )
              }
              placeholder="0.00"
              className={inputClassName}
            />
          </div>

          <div>
            <FieldLabel label="Who Pays First?" htmlFor="lumper-payer" />
            <select
              id="lumper-payer"
              value={draft.lumper.whoPaysFirst}
              onChange={(e) =>
                updateLumper('whoPaysFirst', e.target.value as LumperPayer)
              }
              className={inputClassName}
            >
              <option value="unknown">Unknown</option>
              <option value="carrier_driver">Carrier / Driver (Comchek/EFS/Card)</option>
              <option value="broker">Broker Direct (EFS/Comdata code)</option>
              <option value="shipper_receiver">Shipper / Receiver</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div>
            <FieldLabel label="Will Broker Reimburse Full Amount?" />
            <SegmentedControl<LumperReimburse>
              value={draft.lumper.brokerReimbursesFull}
              onChange={(v) => updateLumper('brokerReimbursesFull', v)}
              name="Lumper full reimbursement"
              options={[
                { value: 'yes', label: 'Yes' },
                { value: 'partial', label: 'Partial' },
                { value: 'no', label: 'No' },
                { value: 'unknown', label: 'Unknown' },
              ]}
            />
          </div>

          <div>
            <FieldLabel label="Broker Approval / Code Needed Before Paying?" />
            <SegmentedControl<'yes' | 'no' | 'unknown'>
              value={draft.lumper.approvalCodeNeeded}
              onChange={(v) => updateLumper('approvalCodeNeeded', v)}
              name="Lumper approval needed"
              options={[
                { value: 'yes', label: 'Yes' },
                { value: 'no', label: 'No' },
                { value: 'unknown', label: 'Unknown' },
              ]}
            />
          </div>

          <div>
            <FieldLabel label="Is Receipt Required?" />
            <SegmentedControl<'yes' | 'no' | 'unknown'>
              value={draft.lumper.receiptRequired}
              onChange={(v) => updateLumper('receiptRequired', v)}
              name="Lumper receipt required"
              options={[
                { value: 'yes', label: 'Yes' },
                { value: 'no', label: 'No' },
                { value: 'unknown', label: 'Unknown' },
              ]}
            />
          </div>
        </div>

        <div className="mt-3">
          <FieldLabel
            label="Reimbursement Process / Limits (Notes)"
            htmlFor="lumper-notes"
          />
          <input
            id="lumper-notes"
            type="text"
            value={draft.lumper.notes}
            onChange={(e) => updateLumper('notes', e.target.value)}
            placeholder="e.g., Must send photo of lumper receipt within 24 hrs; cap $250 without pre-approval"
            className={inputClassName}
          />
        </div>
      </SectionCard>

      {/* Accessorials / Extra Charges */}
      <SectionCard
        title="Accessorials & Extra Charges"
        note="Not agreed until it is in writing." subtitle="Record terms discussed on the phone. Only check 'Confirmed in writing' once listed on the written rate confirmation."
      >
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
          <FileCheck2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
          <span>
            Important: Mark an accessorial as <strong>Confirmed in writing</strong> only after it appears in the broker&apos;s written rate confirmation or other written agreement.
          </span>
        </div>

        <div className="space-y-2.5">
          {visibleAccessorials.map((def) => {
            const item = draft.accessorials[def.key];
            return (
              <div
                key={def.key}
                className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-950/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {def.label}
                    </span>
                    {def.key === 'tonu' && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        ({TECHNICAL_TERM_HINTS.tonu})
                      </span>
                    )}
                    {def.key === 'detention' && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        ({TECHNICAL_TERM_HINTS.detention})
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <SegmentedControl<'yes' | 'no' | 'unknown'>
                      value={item.applies}
                      onChange={(val) =>
                        updateAccessorial(def.key, 'applies', val)
                      }
                      name={`${def.label} applies`}
                      options={[
                        { value: 'yes', label: 'Yes' },
                        { value: 'no', label: 'No' },
                        { value: 'unknown', label: 'Unknown' },
                      ]}
                    />

                    <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={item.confirmedInWriting}
                        onChange={(e) =>
                          updateAccessorial(
                            def.key,
                            'confirmedInWriting',
                            e.target.checked
                          )
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                      />
                      Confirmed in writing
                    </label>
                  </div>
                </div>

                <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  {def.key === 'other' && (
                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        value={item.customName ?? ''}
                        onChange={(e) =>
                          updateAccessorial(
                            def.key,
                            'customName',
                            e.target.value
                          )
                        }
                        placeholder="Charge name"
                        className={inputClassName}
                      />
                    </div>
                  )}
                  <div
                    className={
                      def.key === 'other' ? 'sm:col-span-3' : 'sm:col-span-4'
                    }
                  >
                    <input
                      type="text"
                      value={item.amount}
                      onChange={(e) =>
                        updateAccessorial(def.key, 'amount', e.target.value)
                      }
                      placeholder={`Amount / rate (${def.placeholderAmount})`}
                      className={inputClassName}
                    />
                  </div>
                  <div
                    className={
                      def.key === 'other' ? 'sm:col-span-6' : 'sm:col-span-8'
                    }
                  >
                    <input
                      type="text"
                      value={item.condition}
                      onChange={(e) =>
                        updateAccessorial(def.key, 'condition', e.target.value)
                      }
                      placeholder={def.placeholderCondition}
                      className={inputClassName}
                    />
                  </div>
                </div>

                {def.key === 'detention' && item.applies !== 'no' && (
                  <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <input
                      type="text"
                      value={item.freeTimeHours ?? ''}
                      onChange={(e) =>
                        updateAccessorial(
                          'detention',
                          'freeTimeHours',
                          e.target.value
                        )
                      }
                      placeholder="Free time (e.g., 2 hrs)"
                      className={inputClassName}
                    />
                    <input
                      type="text"
                      value={item.clockStarts ?? ''}
                      onChange={(e) =>
                        updateAccessorial(
                          'detention',
                          'clockStarts',
                          e.target.value
                        )
                      }
                      placeholder="When clock starts (e.g., Appt time if on time)"
                      className={inputClassName}
                    />
                    <input
                      type="text"
                      value={item.proofRequired ?? ''}
                      onChange={(e) =>
                        updateAccessorial(
                          'detention',
                          'proofRequired',
                          e.target.value
                        )
                      }
                      placeholder="Proof required (e.g., Signed in/out BOL + ELD)"
                      className={inputClassName}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </SectionCard>

      {/* Tracking and Communications */}
      <SectionCard
        title="Tracking & Communications"
        subtitle="Confirm tracking app, ELD integration, check-call cadence, and POD photo requirements."
        rightSlot={<Radio className="h-4 w-4 text-slate-400" />}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TriStateToggle
            label="Tracking app required?"
            value={draft.tracking.appRequired}
            onChange={(v) => updateTracking('appRequired', v)}
          />
          <div>
            <FieldLabel label="Tracking App Name" htmlFor="tracking-app-name" />
            <div className="flex flex-wrap gap-1.5">
              {['MacroPoint', 'FourKites', 'Trucker Tools', 'Project44'].map(
                (app) => (
                  <button
                    key={app}
                    type="button"
                    onClick={() => updateTracking('appName', app)}
                    className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                      draft.tracking.appName === app
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {app}
                  </button>
                )
              )}
            </div>
            <input
              id="tracking-app-name"
              type="text"
              value={draft.tracking.appName}
              onChange={(e) => updateTracking('appName', e.target.value)}
              placeholder="App name (or Other)"
              className={`${inputClassName} mt-1.5`}
            />
          </div>

          <TriStateToggle
            label="ELD connection required?"
            value={draft.tracking.eldRequired}
            onChange={(v) => updateTracking('eldRequired', v)}
          />
          <TriStateToggle
            label="Arrival / departure updates required?"
            value={draft.tracking.arrivalDepartureUpdatesRequired}
            onChange={(v) =>
              updateTracking('arrivalDepartureUpdatesRequired', v)
            }
          />
          <TriStateToggle
            label="Photo POD / BOL required?"
            value={draft.tracking.photoPodBolRequired}
            onChange={(v) => updateTracking('photoPodBolRequired', v)}
          />
          <div>
            <FieldLabel label="Check-Call Frequency" htmlFor="check-call" />
            <input
              id="check-call"
              type="text"
              value={draft.tracking.checkCallFrequency}
              onChange={(e) =>
                updateTracking('checkCallFrequency', e.target.value)
              }
              placeholder="e.g., Pickup, daily 9 AM, delivery, or every 4 hrs"
              className={inputClassName}
            />
          </div>
        </div>

        <div className="mt-3">
          <FieldLabel
            label="Other Communication / Billing Instructions"
            htmlFor="tracking-other"
          />
          <input
            id="tracking-other"
            type="text"
            value={draft.tracking.otherInstructions}
            onChange={(e) =>
              updateTracking('otherInstructions', e.target.value)
            }
            placeholder="e.g., Email POD within 48 hrs to ap@broker.com, driver must call on arrival"
            className={inputClassName}
          />
        </div>
      </SectionCard>
    </div>
  );
}
