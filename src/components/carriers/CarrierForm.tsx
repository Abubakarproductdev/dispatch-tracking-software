'use client';

import { ExternalLink, TriangleAlert } from 'lucide-react';
import {
  FieldLabel,
  SectionCard,
  SegmentedControl,
  inputClassName,
  preventEnterSubmit,
} from '@/components/ui/Controls';
import {
  DOCUMENT_LABELS,
  DOCUMENT_ORDER,
  EXPIRING_DOCUMENTS,
  documentRequirement,
  type CarrierReadiness,
} from '@/lib/carrierReadiness';
import { SelectField, TextField } from '@/components/records/RecordParts';
import { AUTHORITY_AGES, COMM_PREFERENCES } from '@/lib/calls/options';
import type {
  CarrierDocument,
  CarrierDocumentType,
  CarrierFields,
  CarrierProfile,
  DocumentStatus,
} from '@/types/carrier';
import { ReadinessBadge } from './ReadinessBadge';

const FMCSA_SNAPSHOT_URL = 'https://safer.fmcsa.dot.gov/CompanySnapshot.aspx';

const DOCUMENT_STATUS_OPTIONS: Array<{ value: DocumentStatus; label: string }> = [
  { value: 'missing', label: 'Missing' },
  { value: 'requested', label: 'Requested, waiting' },
  { value: 'received', label: 'Received' },
  { value: 'checked', label: 'Received & checked' },
  { value: 'needs_replacement', label: 'Needs replacement' },
];

interface CarrierFormProps {
  value: CarrierFields;
  onChange: (next: CarrierFields) => void;
  readiness: CarrierReadiness;
  showNameError: boolean;
}

export function CarrierForm({ value, onChange, readiness, showNameError }: CarrierFormProps) {
  function set<K extends keyof CarrierFields>(key: K, fieldValue: CarrierFields[K]) {
    onChange({ ...value, [key]: fieldValue });
  }

  const profile = value.profile;
  const setProfile = (patch: Partial<CarrierProfile>) => set('profile', { ...profile, ...patch });

  function setDocument(type: CarrierDocumentType, patch: Partial<CarrierDocument>) {
    onChange({
      ...value,
      documents: { ...value.documents, [type]: { ...value.documents[type], ...patch } },
    });
  }

  function textField(key: keyof CarrierFields, label: string, options: { required?: boolean; type?: string; hint?: string; placeholder?: string } = {}) {
    const id = `carrier-${key}`;
    return (
      <div>
        <FieldLabel label={label} htmlFor={id} required={options.required} hint={options.hint} />
        <input
          id={id}
          type={options.type ?? 'text'}
          value={(value[key] as string) ?? ''}
          placeholder={options.placeholder}
          onChange={(e) => set(key, e.target.value as never)}
          onKeyDown={preventEnterSubmit}
          className={inputClassName}
        />
      </div>
    );
  }

  const neededDocs = DOCUMENT_ORDER.filter((t) => documentRequirement(value, t) !== 'not_applicable');
  const notNeededDocs = DOCUMENT_ORDER.filter((t) => documentRequirement(value, t) === 'not_applicable');

  return (
    <div className="flex flex-col gap-4">
      {/* Live readiness summary */}
      <section
        aria-live="polite"
        className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">Dispatch setup:</span>
          <ReadinessBadge status={readiness.status} />
        </div>
        {readiness.reasons.length > 0 && (
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-300">
            {readiness.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        {readiness.warnings.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm text-amber-800 dark:text-amber-300">
            {readiness.warnings.map((w) => (
              <li key={w} className="flex items-start gap-1.5">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {w}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          This is a dispatch-readiness check, not a legal-compliance certificate.
        </p>
      </section>

      <SectionCard title="Company" subtitle="Legal name as shown on the W-9 and insurance.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            {textField('companyName', 'Legal company name', { required: true })}
            {showNameError && !value.companyName.trim() && (
              <p className="mt-1 text-xs font-medium text-red-700 dark:text-red-400">
                Enter the company name so you can find this carrier later.
              </p>
            )}
          </div>
          {textField('dbaName', 'DBA / trade name')}
          {textField('ownerName', 'Owner / authorized contact')}
          {textField('phone', 'Phone', { type: 'tel' })}
          {textField('email', 'Email', { type: 'email' })}
          {textField('afterHoursContact', 'After-hours / emergency contact')}
          <div className="sm:col-span-2">{textField('address', 'Business address')}</div>
        </div>
      </SectionCard>

      <SectionCard
        title="Authority (DOT & MC)"
        subtitle="Look the carrier up on FMCSA yourself and record what you saw."
        rightSlot={
          <a
            href={FMCSA_SNAPSHOT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-300 dark:hover:bg-slate-800"
          >
            Open FMCSA lookup
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {textField('dotNumber', 'USDOT number', { required: true })}
          {textField('mcNumber', 'MC number', {
            required: value.operatingScope !== 'intrastate',
            hint: 'Needed for interstate (state-to-state) work',
          })}
          <div className="sm:col-span-2">
            <FieldLabel label="Where does the carrier operate?" />
            <SegmentedControl
              name="Operating scope"
              value={value.operatingScope}
              onChange={(v) => set('operatingScope', v)}
              options={[
                { value: 'interstate', label: 'Interstate (state to state)' },
                { value: 'intrastate', label: 'Intrastate (one state only)' },
                { value: 'unknown', label: 'Not sure' },
              ]}
            />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel label="FMCSA authority result" />
            <SegmentedControl
              name="Authority result"
              value={value.authorityResult}
              onChange={(v) => set('authorityResult', v)}
              options={[
                { value: 'not_checked', label: 'Not checked yet' },
                { value: 'active', label: 'Active' },
                { value: 'inactive', label: 'Not active' },
              ]}
            />
          </div>
          {textField('authorityCheckedBy', 'Checked by')}
          <div>
            <FieldLabel label="Checked on" htmlFor="carrier-authorityCheckedOn" />
            <input
              id="carrier-authorityCheckedOn"
              type="date"
              value={value.authorityCheckedOn ?? ''}
              onChange={(e) => set('authorityCheckedOn', e.target.value || null)}
              className={inputClassName}
            />
          </div>
          <div className="sm:col-span-2">{textField('authorityNote', 'What you saw (optional)', { placeholder: 'e.g. Authorized for property, insurance on file' })}</div>
        </div>
      </SectionCard>

      <SectionCard title="What they told us" subtitle="Filled in by the calls. Their words, not checked by anyone.">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            id="carrier-relationship"
            label="Where we stand"
            value={profile.relationship}
            onChange={(relationship) => setProfile({ relationship })}
            options={[{ value: 'unknown', label: 'Unknown' }, { value: 'lead', label: 'Cold call, not set up yet' }, { value: 'onboarding', label: 'Getting set up' }, { value: 'active', label: 'Working with us' }, { value: 'inactive', label: 'Not working with us' }]}
          />
          <SelectField
            id="carrier-operatingType"
            label="Kind of carrier"
            value={profile.operatingType}
            onChange={(operatingType) => setProfile({ operatingType })}
            options={[{ value: 'unknown', label: 'Unknown' }, { value: 'owner_operator', label: 'Owner-operator' }, { value: 'small_fleet', label: 'Small fleet' }, { value: 'company_driver', label: 'Company driver' }, { value: 'other', label: 'Other' }]}
          />
          <SelectField
            id="carrier-authorityOwner"
            label="Runs under"
            value={profile.authorityOwner}
            onChange={(authorityOwner) => setProfile({ authorityOwner })}
            options={[{ value: 'unknown', label: 'Unknown' }, { value: 'own', label: 'Its own MC' }, { value: 'leased', label: 'Another company’s MC (leased on)' }]}
          />
          {profile.authorityOwner === 'leased' ? (
            <TextField id="carrier-leasedTo" label="Leased on to" value={profile.leasedToCompany} onChange={(leasedToCompany) => setProfile({ leasedToCompany })} />
          ) : (
            <SelectField id="carrier-authorityAge" label="Age of the authority" value={profile.authorityAge} onChange={(authorityAge) => setProfile({ authorityAge })} options={[{ value: '', label: 'Unknown' }, ...AUTHORITY_AGES]} />
          )}
          <TextField id="carrier-truckCount" label="Trucks" value={profile.truckCount} onChange={(truckCount) => setProfile({ truckCount })} />
          <TextField id="carrier-driverCount" label="Drivers" value={profile.driverCount} onChange={(driverCount) => setProfile({ driverCount })} />
          <TextField id="carrier-states" label="States they run" value={profile.statesServed} onChange={(statesServed) => setProfile({ statesServed })} />
          <TextField id="carrier-lanes" label="Lanes they like" value={profile.preferredLanes} onChange={(preferredLanes) => setProfile({ preferredLanes })} />
          <TextField id="carrier-avoid" label="Places or freight to avoid" value={profile.avoid} onChange={(avoid) => setProfile({ avoid })} />
          <SelectField id="carrier-comm" label="Best way to reach them" value={profile.commPreference} onChange={(commPreference) => setProfile({ commPreference })} options={[{ value: 'unknown', label: 'Unknown' }, ...(COMM_PREFERENCES as { value: CarrierProfile['commPreference']; label: string }[])]} />
          <div className="sm:col-span-2">
            <TextField id="carrier-needs" label="What they need from a dispatcher" value={profile.dispatchNeeds} onChange={(dispatchNeeds) => setProfile({ dispatchNeeds })} />
          </div>
        </div>
        {(profile.haulLength.length > 0 || profile.findsLoads.length > 0) && (
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
            {[profile.haulLength.length > 0 && `Trips: ${profile.haulLength.join(', ')}.`, profile.findsLoads.length > 0 && `Finds loads through: ${profile.findsLoads.join(', ')}.`].filter(Boolean).join(' ')}
          </p>
        )}
      </SectionCard>

      <SectionCard title="Payment" subtitle="Who the broker pays after delivery.">
        <FieldLabel label="Does the carrier use a factoring company?" />
        <SegmentedControl
          name="Uses factoring"
          value={value.usesFactoring}
          onChange={(v) => set('usesFactoring', v)}
          options={[
            { value: 'yes', label: 'Yes (needs NOA)' },
            { value: 'no', label: 'No (needs voided check)' },
            { value: 'unknown', label: 'Not sure' },
          ]}
        />
        {value.usesFactoring === 'yes' && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {textField('factoringCompany', 'Factoring company', { required: true })}
            {textField('factoringContact', 'Factoring contact (name / phone / email)')}
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          Do not type bank account numbers here. Upload the voided check in Files below.
        </p>
      </SectionCard>

      <SectionCard title="Special freight" subtitle="Turn on only what this carrier actually hauls.">
        <div className="flex flex-col gap-3">
          {(
            [
              ['haulsHazmat', 'Hauls hazmat (needs hazmat permit)'],
              ['haulsLiquor', 'Hauls liquor (needs liquor permit)'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex min-h-[44px] items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={value[key]}
                onChange={(e) => set(key, e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-blue-600"
              />
              {label}
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Tanker is a driver CDL endorsement, so it goes on the driver (Step 4).
        </p>
      </SectionCard>

      <SectionCard title="Documents" subtitle="Mark what you have. Upload the files below. An upload sets the status to Received.">
        <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
          {neededDocs.map((type) => {
            const doc = value.documents[type];
            const requirement = documentRequirement(value, type);
            const statusId = `doc-status-${type}`;
            return (
              <div key={type} className="grid gap-3 py-3 first:pt-0 sm:grid-cols-[1fr_190px_160px] sm:items-end">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor={statusId} className="text-sm font-medium">
                      {DOCUMENT_LABELS[type]}
                    </label>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                        requirement === 'required'
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {requirement === 'required' ? 'Required' : 'Optional'}
                    </span>
                  </div>
                  <input
                    aria-label={`${DOCUMENT_LABELS[type]} note`}
                    value={doc.note}
                    placeholder="Note (optional)"
                    onChange={(e) => setDocument(type, { note: e.target.value })}
                    onKeyDown={preventEnterSubmit}
                    className={`${inputClassName} mt-2`}
                  />
                </div>
                <select
                  id={statusId}
                  value={doc.status}
                  onChange={(e) => setDocument(type, { status: e.target.value as DocumentStatus })}
                  className={inputClassName}
                >
                  {DOCUMENT_STATUS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                {EXPIRING_DOCUMENTS.includes(type) ? (
                  <div>
                    <label htmlFor={`doc-exp-${type}`} className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                      Expires on
                    </label>
                    <input
                      id={`doc-exp-${type}`}
                      type="date"
                      value={doc.expiresOn ?? ''}
                      onChange={(e) => setDocument(type, { expiresOn: e.target.value || null })}
                      className={inputClassName}
                    />
                  </div>
                ) : (
                  <span className="hidden sm:block" />
                )}
              </div>
            );
          })}
        </div>
        {notNeededDocs.length > 0 && (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Not needed for this carrier: {notNeededDocs.map((t) => DOCUMENT_LABELS[t]).join(', ')}.
          </p>
        )}
      </SectionCard>

      <SectionCard title="Block & notes">
        <label className="flex min-h-[44px] items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            checked={value.manuallyBlocked}
            onChange={(e) => set('manuallyBlocked', e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 accent-red-600"
          />
          Block this carrier (no new loads)
        </label>
        {value.manuallyBlocked && (
          <div className="mt-2">{textField('blockReason', 'Why is it blocked?', { required: true })}</div>
        )}
        <div className="mt-4">
          <FieldLabel label="Notes" htmlFor="carrier-notes" />
          <textarea
            id="carrier-notes"
            rows={3}
            value={value.notes}
            onChange={(e) => set('notes', e.target.value)}
            className={inputClassName}
          />
        </div>
      </SectionCard>
    </div>
  );
}
