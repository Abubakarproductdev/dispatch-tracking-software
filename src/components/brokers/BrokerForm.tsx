'use client';

import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import { FieldLabel, SectionCard, SegmentedControl, inputClassName } from '@/components/ui/Controls';
import {
  CheckboxField,
  DateField,
  NumberField,
  SelectField,
  StatusPill,
  TextField,
  WarningsBox,
} from '@/components/records/RecordParts';
import {
  CHANNEL_LABELS,
  PACKET_ITEM_LABELS,
  PACKET_ITEM_ORDER,
  PACKET_STATUS_LABELS,
  getBrokerWarnings,
  getCarrierSetup,
  updateCarrierSetup,
} from '@/lib/brokers';
import type { BrokerContact, BrokerFields, PacketStatus, SendChannel } from '@/types/broker';
import type { AuthorityResult, YesNoUnknown } from '@/types/carrier';

const FMCSA_SNAPSHOT_URL = 'https://safer.fmcsa.dot.gov/CompanySnapshot.aspx';

const CHANNEL_OPTIONS = (Object.keys(CHANNEL_LABELS) as SendChannel[]).map((c) => ({ value: c, label: CHANNEL_LABELS[c] }));

export function packetStatusPill(status: PacketStatus) {
  const tone = status === 'approved' ? 'green' : status === 'sent' ? 'amber' : status === 'rejected' ? 'red' : 'slate';
  return <StatusPill tone={tone}>{PACKET_STATUS_LABELS[status]}</StatusPill>;
}

export function authorityPill(result: AuthorityResult) {
  if (result === 'active') return <StatusPill tone="green">Authority active</StatusPill>;
  if (result === 'inactive') return <StatusPill tone="red">Authority NOT active</StatusPill>;
  return <StatusPill tone="amber">Authority not checked</StatusPill>;
}

export interface CarrierChoice {
  id: string;
  name: string;
}

export function BrokerForm({
  value,
  onChange,
  carriers,
  showValidation,
}: {
  value: BrokerFields;
  onChange: (next: BrokerFields) => void;
  carriers: CarrierChoice[];
  showValidation: boolean;
}) {
  function set<K extends keyof BrokerFields>(key: K, v: BrokerFields[K]) {
    onChange({ ...value, [key]: v });
  }

  function setContact(id: string, patch: Partial<BrokerContact>) {
    set('contacts', value.contacts.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  function addContact() {
    set('contacts', [...value.contacts, { id: crypto.randomUUID(), name: '', role: '', phone: '', email: '' }]);
  }

  function togglePacketItem(item: (typeof PACKET_ITEM_ORDER)[number], on: boolean) {
    set('packetItems', on ? [...value.packetItems, item] : value.packetItems.filter((i) => i !== item));
  }

  return (
    <div className="flex flex-col gap-4">
      <WarningsBox
        heading="Broker check:"
        badge={authorityPill(value.authorityResult)}
        warnings={getBrokerWarnings(value)}
        okText="All key details entered."
      />

      <SectionCard title="Company">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="broker-name"
            label="Broker company name"
            required
            value={value.companyName}
            onChange={(v) => set('companyName', v)}
            error={showValidation && !value.companyName.trim() ? 'Enter the broker’s name.' : null}
          />
          <TextField id="broker-mc" label="MC number" value={value.mcNumber} onChange={(v) => set('mcNumber', v)} />
          <TextField id="broker-dot" label="USDOT number" value={value.dotNumber} onChange={(v) => set('dotNumber', v)} />
          <TextField id="broker-phone" label="Main phone" type="tel" value={value.mainPhone} onChange={(v) => set('mainPhone', v)} />
          <TextField id="broker-email" label="Main email" type="email" value={value.mainEmail} onChange={(v) => set('mainEmail', v)} />
          <TextField id="broker-portal" label="Carrier portal website" type="url" value={value.portalUrl} onChange={(v) => set('portalUrl', v)} placeholder="https://" />
          <div className="sm:col-span-2">
            <TextField id="broker-after-hours" label="After-hours contact" value={value.afterHoursContact} onChange={(v) => set('afterHoursContact', v)} />
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Authority check"
        subtitle="Look the broker up on FMCSA and record what you saw."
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
        <FieldLabel label="FMCSA broker authority" />
        <SegmentedControl<AuthorityResult>
          name="Broker authority"
          value={value.authorityResult}
          onChange={(v) => set('authorityResult', v)}
          options={[
            { value: 'not_checked', label: 'Not checked yet' },
            { value: 'active', label: 'Active' },
            { value: 'inactive', label: 'Not active' },
          ]}
        />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <TextField id="broker-checked-by" label="Checked by" value={value.authorityCheckedBy} onChange={(v) => set('authorityCheckedBy', v)} />
          <DateField id="broker-checked-on" label="Checked on" value={value.authorityCheckedOn} onChange={(v) => set('authorityCheckedOn', v)} />
        </div>
      </SectionCard>

      <SectionCard
        title="Contacts"
        subtitle="Who to call for loads, setup, payments and after hours."
        rightSlot={
          <button
            type="button"
            onClick={addContact}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add contact
          </button>
        }
      >
        {value.contacts.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">No contacts yet. Press Add contact.</p>
        ) : (
          <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
            {value.contacts.map((c, i) => (
              <div key={c.id} className="grid gap-3 py-3 first:pt-0 sm:grid-cols-[1fr_1fr_1fr_1fr_auto] sm:items-end">
                <TextField id={`contact-name-${c.id}`} label={`Contact ${i + 1} name`} value={c.name} onChange={(v) => setContact(c.id, { name: v })} />
                <TextField id={`contact-role-${c.id}`} label="Role" value={c.role} onChange={(v) => setContact(c.id, { role: v })} placeholder="e.g. Carrier setup" />
                <TextField id={`contact-phone-${c.id}`} label="Phone" type="tel" value={c.phone} onChange={(v) => setContact(c.id, { phone: v })} />
                <TextField id={`contact-email-${c.id}`} label="Email" type="email" value={c.email} onChange={(v) => setContact(c.id, { email: v })} />
                <button
                  type="button"
                  onClick={() => set('contacts', value.contacts.filter((x) => x.id !== c.id))}
                  aria-label={`Remove contact ${c.name || i + 1}`}
                  title="Remove contact"
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Payment & invoices" subtitle="How and when this broker pays.">
        <div className="grid gap-4 sm:grid-cols-3">
          <NumberField id="broker-terms" label="Pays within" unit="days" hint="e.g. 30 for Net 30" value={value.paymentTermsDays} onChange={(v) => set('paymentTermsDays', v)} />
        </div>
        <div className="mt-4">
          <FieldLabel label="Quick pay offered?" />
          <SegmentedControl<YesNoUnknown>
            name="Quick pay"
            value={value.quickPay}
            onChange={(v) => set('quickPay', v)}
            options={[
              { value: 'yes', label: 'Yes' },
              { value: 'no', label: 'No' },
              { value: 'unknown', label: 'Not sure' },
            ]}
          />
        </div>
        {value.quickPay === 'yes' && (
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <NumberField id="broker-qp-fee" label="Quick pay fee" unit="%" step="0.1" value={value.quickPayFeePercent} onChange={(v) => set('quickPayFeePercent', v)} />
            <NumberField id="broker-qp-days" label="Quick pay within" unit="days" value={value.quickPayDays} onChange={(v) => set('quickPayDays', v)} />
          </div>
        )}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <SelectField<SendChannel> id="broker-invoice-channel" label="Send invoices by" value={value.invoiceChannel} onChange={(v) => set('invoiceChannel', v)} options={CHANNEL_OPTIONS} />
          <TextField id="broker-invoice-to" label="Send invoices to" value={value.invoiceSendTo} onChange={(v) => set('invoiceSendTo', v)} placeholder="Email, portal or address" />
          <div className="sm:col-span-2">
            <TextField
              id="broker-invoice-notes"
              label="Invoice instructions"
              value={value.invoiceInstructions}
              onChange={(v) => set('invoiceInstructions', v)}
              placeholder="e.g. Put load # in subject; attach RC + BOL + POD in one PDF"
            />
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          If the carrier uses factoring, invoices usually go to the factoring company instead (set on the invoice in Step 13).
        </p>
      </SectionCard>

      <SectionCard title="Carrier setup packet" subtitle="What this broker asks for, and how to send it.">
        <FieldLabel label="This broker asks for" />
        <div className="grid gap-x-6 sm:grid-cols-2">
          {PACKET_ITEM_ORDER.map((item) => (
            <CheckboxField key={item} label={PACKET_ITEM_LABELS[item]} checked={value.packetItems.includes(item)} onChange={(on) => togglePacketItem(item, on)} />
          ))}
        </div>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <TextField id="broker-packet-other" label="Anything else they ask for" value={value.packetOtherItems} onChange={(v) => set('packetOtherItems', v)} placeholder="e.g. COI must list them as certificate holder" />
          </div>
          <SelectField<SendChannel> id="broker-packet-channel" label="Send the packet by" value={value.packetChannel} onChange={(v) => set('packetChannel', v)} options={CHANNEL_OPTIONS} />
          <TextField id="broker-packet-to" label="Send the packet to" value={value.packetSendTo} onChange={(v) => set('packetSendTo', v)} placeholder="Email or portal name" />
        </div>
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          Don’t send bank details by plain email if the broker has a secure portal.
        </p>
      </SectionCard>

      <SectionCard title="Setup status for each carrier" subtitle="A carrier must be approved by this broker before it can book this broker’s loads.">
        {carriers.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">No carriers yet. Add carriers on the Carriers page first.</p>
        ) : (
          <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
            {carriers.map((carrier) => {
              const setup = getCarrierSetup(value, carrier.id);
              const update = (patch: Parameters<typeof updateCarrierSetup>[2]) => onChange(updateCarrierSetup(value, carrier.id, patch));
              return (
                <div key={carrier.id} className="py-4 first:pt-0">
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <span className="font-medium">{carrier.name}</span>
                    {packetStatusPill(setup.status)}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <SelectField<PacketStatus>
                      id={`setup-status-${carrier.id}`}
                      label="Packet status"
                      value={setup.status}
                      onChange={(status) => update({ status })}
                      options={(Object.keys(PACKET_STATUS_LABELS) as PacketStatus[]).map((s) => ({ value: s, label: PACKET_STATUS_LABELS[s] }))}
                    />
                    <DateField id={`setup-sent-${carrier.id}`} label="Sent on" value={setup.sentOn} onChange={(sentOn) => update({ sentOn })} />
                    <DateField id={`setup-response-${carrier.id}`} label="Answer received on" value={setup.responseOn} onChange={(responseOn) => update({ responseOn })} />
                    <TextField id={`setup-by-${carrier.id}`} label="Sent by" value={setup.sentBy} onChange={(sentBy) => update({ sentBy })} />
                    <TextField id={`setup-to-${carrier.id}`} label="Sent to" value={setup.sentTo} onChange={(sentTo) => update({ sentTo })} placeholder="Email or portal" />
                    <TextField id={`setup-note-${carrier.id}`} label="Note" value={setup.note} onChange={(note) => update({ note })} placeholder="e.g. Rejected: needs $1M auto" />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Tracking & notes">
        <TextField
          id="broker-tracking"
          label="Tracking requirements"
          value={value.trackingRequirements}
          onChange={(v) => set('trackingRequirements', v)}
          placeholder="e.g. Macropoint required; check call every 4 hours"
        />
        <div className="mt-4">
          <FieldLabel label="Notes" htmlFor="broker-notes" hint="Facts only: what happened and when" />
          <textarea
            id="broker-notes"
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
