'use client';

import Link from 'next/link';
import { useState } from 'react';
import { DocumentsPanel } from '@/components/documents/DocumentsPanel';
import { Tile, fieldClass, primaryClass } from '@/components/ui/fields';
import { useYourName } from '@/components/ui/useYourName';
import { truckText } from '@/lib/carrierSummary';
import { findTruckConflicts } from '@/lib/booking';
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import { profitOf } from '@/lib/filters/profit';
import { setFlow } from '@/lib/loadEdit';
import { SIMPLE_STAGES, cityOf, loadName, milesOf, routeOf, stopAddress, stopTime } from '@/lib/loads';
import { GO_STEPS, bringList, dispatchMessage, rcRows, rcState } from '@/lib/paperwork';
import type { LoadStage } from '@/types/loadRecord';
import { Card, CopyButton, Facts, Progress, StepPage, Tick, linkClass, useLoad } from './parts';

export function DispatchStep() {
  const w = useLoad();
  const { load, carrier, truck, driver, change } = w;
  const [yourName] = useYourName();
  const [withRate, setWithRate] = useState(false);
  if (!load) return <StepPage slug="dispatch" needsLoad>{null}</StepPage>;
  const m = milesOf(load);
  const p = profitOf(load, carrier, truck);
  const flow = load.flow!;
  const { text, missing } = dispatchMessage(load, driver?.name ?? '', withRate);
  const clash = findTruckConflicts({ ...load, truckId: load.truckId ?? w.active.truckId }, w.loads);
  const wrong = rcRows(load, carrier).filter((r) => rcState(r, flow.rc[r.id]) === 'different');
  const nothing = (['palletJackRequired', 'liftgateRequired', 'strapsOrLoadBarsRequired'] as const).every((k) => load.call.loadingChecklist[k] === 'no');
  const road = routeOf(load)?.route.facts.limits[0];
  const warnings = [
    flow.driver.answer === 'rejected' && 'The driver said no to this load in Step 5.',
    flow.driver.answer === null && 'The driver did not say yes yet (Step 5).',
    wrong.length > 0 && `The rate confirmation is still wrong: ${wrong.map((r) => r.label.toLowerCase()).join(', ')}.`,
    !load.checks['rc:signed'] && 'The rate confirmation is not marked as signed (Step 7).',
    road && `${road}. Ask the stop for the truck entrance.`,
    clash.length > 0 && `This truck may be busy with load ${loadName(clash[0])} at the same time.`,
  ].filter((x): x is string => Boolean(x));
  const done = GO_STEPS.filter((s) => load.checks[s.id]).length;
  const f = load.call.freight;
  const b = load.call.broker;
  const known = SIMPLE_STAGES.some((s) => s.id === load.stage);
  const dispatched = !['found', 'waiting_carrier_ok', 'broker_setup', 'rc_check', 'booked'].includes(load.stage);
  return (
    <StepPage slug="dispatch" needsLoad>
      <div key={load.id} className="flex flex-col gap-4">
        {warnings.length > 0 && !dispatched && <ul className="list-disc space-y-1 rounded-xl bg-amber-50 p-4 pl-8 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">{warnings.map((x) => <li key={x}>{x}</li>)}</ul>}
        <div className="grid gap-3 sm:grid-cols-4">
          <Tile label="Rate" value={load.call.rate.brokerBaseRate === null ? 'Unknown' : `$${load.call.rate.brokerBaseRate.toLocaleString('en-US')}`} />
          <Tile label="Profit" value={p.total === null ? 'Unknown' : `${p.total < 0 ? '-' : ''}$${Math.abs(Math.round(p.total)).toLocaleString('en-US')}`} tone={p.total === null ? 'plain' : p.total < 0 ? 'bad' : 'good'} />
          <Tile label="Miles" value={m.loaded === null ? 'Unknown' : `${m.loaded.toLocaleString('en-US')}${m.empty === null ? '' : ` + ${m.empty.toLocaleString('en-US')} empty`}`} />
          <label className="block rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
            <span className="mb-1 block">Status</span>
            <select value={load.stage} onChange={(e) => { const stage = e.target.value as LoadStage; w.edit('loads', load.id, { stage }); }} className={fieldClass}>
              {!known && <option value={load.stage}>{load.stage.replace(/_/g, ' ')}</option>}
              {SIMPLE_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </label>
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card title="Message for the driver" aside={<CopyButton text={text} label="Copy the message" strong />}>
            {missing.length > 0 && <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-100"><strong>Still missing:</strong> {missing.join(', ')}. <Link href="/workflow/call-broker" className="font-semibold underline">Fill in at Step 4</Link></p>}
            <pre className="max-h-[480px] overflow-y-auto rounded-lg bg-slate-50 p-3 font-sans text-sm whitespace-pre-wrap dark:bg-slate-950">{text}</pre>
            <label className="mt-3 block text-sm font-medium"><span className="mb-1 block">Add your own words</span><textarea rows={2} value={flow.driverNotes} onChange={(e) => change(setFlow({ driverNotes: e.target.value }))} className={fieldClass} /></label>
            <label className="mt-1 flex min-h-[44px] cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={withRate} onChange={() => setWithRate(!withRate)} className="h-5 w-5 accent-blue-600" /> Show the rate in the message</label>
          </Card>
          <div className="flex flex-col gap-4">
            <Card title="Before the truck rolls" aside={<Progress done={done} all={GO_STEPS.length} what="done" />}>
              <ul>{GO_STEPS.map((s) => <Tick key={s.id} id={s.id} label={s.label} extra={s.href && <Link href={s.href as '/weather'} className={`inline-flex min-h-[44px] items-center text-sm ${linkClass}`}>{s.link}</Link>} />)}</ul>
              <button type="button" disabled={dispatched} onClick={() => w.edit('loads', load.id, { stage: 'driver_sheet_sent' })} className={`mt-3 w-full ${primaryClass}`}>{dispatched ? 'Dispatched' : 'Mark as dispatched'}</button>
            </Card>
          </div>
        </div>
        <Card title="The whole load">
          <Facts
            columns
            rows={[
              { label: 'Load number', text: load.brokerLoadNumber },
              { label: 'Broker', text: [load.brokerName, b.contactName, b.phone, b.email].filter((x) => x.trim()).join(', ') },
              { label: 'Carrier', text: [carrier?.companyName, carrier?.phone].filter(Boolean).join(', ') },
              { label: 'Driver', text: [driver?.name, driver?.phone].filter(Boolean).join(', ') },
              { label: 'Truck', text: truck ? [truck.unitNumber, truckText(truck), truck.trailerNumber && `trailer ${truck.trailerNumber}`].filter(Boolean).join(', ') : '' },
              { label: 'Broker wants', text: load.call.loadBasics.equipmentRequired ? EQUIPMENT_LABELS[load.call.loadBasics.equipmentRequired] : '' },
              ...load.call.stops.map((s, i) => ({ label: `${i + 1}. ${s.type === 'pickup' ? 'Pickup' : 'Delivery'}`, text: [s.facilityName, stopAddress(s) || cityOf(s), stopTime(s), s.referenceNumber && `number ${s.referenceNumber}`].filter(Boolean).join(', ') })),
              { label: 'Goods', text: [f.commodity, f.totalWeightLbs !== null && `${f.totalWeightLbs.toLocaleString('en-US')} lbs`, f.pallets !== null && `${f.pallets} pallets`].filter(Boolean).join(', ') },
              { label: 'Needed', text: bringList(load).join(', ') || (nothing ? 'Nothing extra' : '') },
              { label: 'Detention', text: load.call.accessorials.detention.amount },
              { label: 'Tracking', text: load.call.tracking.appRequired === 'yes' ? load.call.tracking.appName || 'App needed' : load.call.tracking.appRequired === 'no' ? 'No app' : '' },
              { label: 'Paid after', text: load.call.terms.paymentTermsDays === null ? '' : `${load.call.terms.paymentTermsDays} days` },
              { label: 'Rules', text: [load.call.terms.restrictions, flow.rcNotes].filter((x) => x.trim()).join('. ') },
            ]}
          />
        </Card>
        <DocumentsPanel key={`files${load.id}`} ownerType="load" ownerId={load.id} yourName={yourName} title="Files of this load" presetType="bol" />
      </div>
    </StepPage>
  );
}
