'use client';

import { useMemo, useState } from 'react';
import { Building2 } from 'lucide-react';
import {
  EditorFrame,
  PageHeader,
  PrimaryButton,
  RecordListPanel,
  matchesSearch,
} from '@/components/records/RecordParts';
import { useRecordEditor } from '@/components/records/useRecordEditor';
import {
  emptyCarrierFields,
  getCarrierReadiness,
  readinessSummary,
  withCarrierDefaults,
} from '@/lib/carrierReadiness';
import type { Carrier, CarrierFields } from '@/types/carrier';
import { CarrierForm } from './CarrierForm';
import { ReadinessBadge } from './ReadinessBadge';

export function CarriersPage() {
  const [search, setSearch] = useState('');

  const editor = useRecordEditor<CarrierFields, Carrier>({
    collection: 'carriers',
    empty: emptyCarrierFields,
    toFields: (r) => withCarrierDefaults(r),
    validate: (f) => (f.companyName.trim() ? null : 'Enter the company name, then save again.'),
    labelOf: (f) => f.companyName,
    noun: 'carrier',
  });

  const readiness = useMemo(() => getCarrierReadiness(editor.form), [editor.form]);
  const carriers = editor.records ?? [];

  const items = carriers
    .filter((c) => matchesSearch(search, [c.companyName, c.dbaName, c.mcNumber, c.dotNumber, c.ownerName, c.phone]))
    .sort((a, b) => a.companyName.localeCompare(b.companyName))
    .map((c) => {
      const r = getCarrierReadiness(withCarrierDefaults(c));
      return {
        id: c.id,
        title: c.companyName,
        subtitle: `MC ${c.mcNumber || '—'} · DOT ${c.dotNumber || '—'}`,
        badge: <ReadinessBadge status={r.status} />,
        detail: r.status === 'Ready' ? undefined : readinessSummary(r),
      };
    });

  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-6 sm:px-6">
      <PageHeader
        title="Carriers"
        description="Carrier companies, their authority and documents, and whether they are ready for loads."
        action={<PrimaryButton onClick={() => editor.startNew()}>Add carrier</PrimaryButton>}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
        <RecordListPanel
          label="Carrier list"
          items={items}
          totalCount={carriers.length}
          loading={editor.records === null}
          loadError={editor.loadError}
          selectedId={editor.selectedId}
          onSelect={(id) => {
            const record = carriers.find((c) => c.id === id);
            if (record) editor.open(record);
          }}
          search={search}
          onSearch={setSearch}
          searchPlaceholder="Name, MC, DOT, phone"
          emptyIcon={Building2}
          emptyTitle="No carriers yet"
          emptyText="Add the first carrier you dispatch for."
          addLabel="Add carrier"
          onAdd={() => editor.startNew()}
        />

        <EditorFrame
          editor={editor}
          noun="carrier"
          files="carrier"
          title={editor.savedForm.companyName}
          emptyHint={<>Pick a carrier from the list, or press <strong>Add carrier</strong>.</>}
        >
          <CarrierForm value={editor.form} onChange={editor.setForm} readiness={readiness} showNameError={editor.showValidation} />
        </EditorFrame>
      </div>
    </main>
  );
}
