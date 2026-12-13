'use client';

import { useEffect, useMemo, useState } from 'react';
import { Handshake } from 'lucide-react';
import {
  EditorFrame,
  PageHeader,
  PrimaryButton,
  RecordListPanel,
  matchesSearch,
} from '@/components/records/RecordParts';
import { useRecordEditor } from '@/components/records/useRecordEditor';
import { fetchRecords } from '@/lib/api';
import { approvedCount, emptyBrokerFields, getBrokerWarnings, withBrokerDefaults } from '@/lib/brokers';
import type { Broker, BrokerFields } from '@/types/broker';
import type { Carrier } from '@/types/carrier';
import { BrokerForm, authorityPill, type CarrierChoice } from './BrokerForm';

export function BrokersPage() {
  const [search, setSearch] = useState('');
  const [carriers, setCarriers] = useState<CarrierChoice[]>([]);

  useEffect(() => {
    fetchRecords<Carrier>('carriers')
      .then((list) =>
        setCarriers(
          list
            .map((c) => ({ id: c.id, name: c.companyName }))
            .sort((a, b) => a.name.localeCompare(b.name))
        )
      )
      .catch(() => setCarriers([]));
  }, []);

  const editor = useRecordEditor<BrokerFields, Broker>({
    collection: 'brokers',
    empty: emptyBrokerFields,
    toFields: (r) => withBrokerDefaults(r),
    validate: (f) => (f.companyName.trim() ? null : 'Enter the broker’s name, then save again.'),
    labelOf: (f) => f.companyName,
    noun: 'broker',
  });

  const brokers = useMemo(() => editor.records ?? [], [editor.records]);

  const items = brokers
    .map((b) => ({ ...withBrokerDefaults(b), id: b.id }))
    .filter((b) =>
      matchesSearch(search, [b.companyName, b.mcNumber, b.mainPhone, b.mainEmail, ...b.contacts.flatMap((c) => [c.name, c.phone, c.email])])
    )
    .sort((a, b) => a.companyName.localeCompare(b.companyName))
    .map((b) => {
      const approved = approvedCount(b);
      return {
        id: b.id,
        title: b.companyName,
        subtitle: `MC ${b.mcNumber || '—'} · ${b.paymentTermsDays !== null ? `pays in ${b.paymentTermsDays} days` : 'payment terms unknown'} · approved with ${approved} carrier${approved === 1 ? '' : 's'}`,
        badge: authorityPill(b.authorityResult),
        detail: getBrokerWarnings(b)[0],
      };
    });

  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-6 sm:px-6">
      <PageHeader
        title="Brokers"
        description="Broker contacts, payment terms, and each carrier’s setup-packet status."
        action={<PrimaryButton onClick={() => editor.startNew()}>Add broker</PrimaryButton>}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
        <RecordListPanel
          label="Broker list"
          items={items}
          totalCount={brokers.length}
          loading={editor.records === null}
          loadError={editor.loadError}
          selectedId={editor.selectedId}
          onSelect={(id) => {
            const record = brokers.find((b) => b.id === id);
            if (record) editor.open(record);
          }}
          search={search}
          onSearch={setSearch}
          searchPlaceholder="Name, MC, contact, phone"
          emptyIcon={Handshake}
          emptyTitle="No brokers yet"
          emptyText="Add the brokers you book loads with."
          addLabel="Add broker"
          onAdd={() => editor.startNew()}
        />

        <EditorFrame
          editor={editor}
          noun="broker"
          files="broker"
          title={editor.savedForm.companyName}
          emptyHint={<>Pick a broker from the list, or press <strong>Add broker</strong>.</>}
        >
          <BrokerForm value={editor.form} onChange={editor.setForm} carriers={carriers} showValidation={editor.showValidation} />
        </EditorFrame>
      </div>
    </main>
  );
}
