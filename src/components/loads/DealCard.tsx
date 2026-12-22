'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Check, Phone, RotateCcw, TriangleAlert, X } from 'lucide-react';
import { MoreDetailsAccordion } from '@/components/ui/Controls';
import { approvalState } from '@/lib/booking';
import { NOT_BOOKED_REASONS, isBooked, type BookGate } from '@/lib/deal';
import { isExceptionStage } from '@/lib/loadStages';
import { emptyTerms } from '@/lib/calls/brokerFields';
import type { AccessorialKey, YesNoUnknown } from '@/types/load';
import type { CallDetails, CarrierApproval, LoadRecord } from '@/types/loadRecord';
import { useDraft, type Draft } from './BookCards';
import { Choice, Field, Tile, buttonClass, cardClass, numberText, outlineClass, primaryClass, toNumber, usd } from './fields';
import { CopyButton } from './visuals';

export interface DriverAnswer {
  yes: boolean;
  person: string;
  method: CarrierApproval['method'];
}

const EXTRAS: { key: AccessorialKey; label: string; hint: string }[] = [
  { key: 'detention', label: 'Detention', hint: '$50 per hour' },
  { key: 'layover', label: 'Layover', hint: '$250 per day' },
  { key: 'tonu', label: 'They cancel (TONU)', hint: '$250' },
  { key: 'extra_stop', label: 'Extra stop', hint: '$75' },
];
const YES_NO: { value: YesNoUnknown; label: string }[] = [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }];
const clock = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Session 1, last step: write down the call, ask the driver, then Book or Don't book. */
export function DealCard({
  load, yourName, busy, driver, askText, gateFor, onBook, onDontBook, onSaveTerms, onOpenAgain, onOpenCheck, onDraft,
}: {
  load: LoadRecord;
  yourName: string;
  busy: boolean;
  driver: { name: string; phone: string } | null;
  /** The words to send to the driver. */
  askText: (call: CallDetails) => string;
  gateFor: (call: CallDetails) => BookGate;
  onBook: (call: CallDetails, answer: DriverAnswer | null) => void;
  onDontBook: (call: CallDetails, reason: string, answer: DriverAnswer | null) => void;
  onSaveTerms: (call: CallDetails) => void;
  onOpenAgain: () => void;
  onOpenCheck: () => void;
  onDraft: (draft: Draft | null) => void;
}) {
  const c = load.call;
  const terms = c.terms ?? emptyTerms();
  const pickup = c.stops.find((s) => s.type === 'pickup');
  const [loadId, setLoadId] = useState(c.broker.loadId);
  const [rate, setRate] = useState(numberText(c.rate.brokerBaseRate));
  const [allIn, setAllIn] = useState(c.rate.isAllIn);
  const [pickupNumber, setPickupNumber] = useState(pickup?.referenceNumber ?? '');
  const [extras, setExtras] = useState(() => Object.fromEntries(EXTRAS.map((e) => [e.key, c.accessorials[e.key].applies === 'no' ? '0' : c.accessorials[e.key].amount])) as Record<AccessorialKey, string>);
  const [free, setFree] = useState(c.accessorials.detention.freeTimeHours ?? '');
  const [lumper, setLumper] = useState(c.lumper.expected);
  const [app, setApp] = useState(c.tracking.appRequired);
  const [appName, setAppName] = useState(c.tracking.appName);
  const [calls, setCalls] = useState(c.tracking.checkCallFrequency);
  const [days, setDays] = useState(numberText(terms.paymentTermsDays));
  const [packet, setPacket] = useState(terms.packetRequired);
  const [papers, setPapers] = useState(terms.docsNeeded);
  const [special, setSpecial] = useState(c.freight.specialHandlingNotes);
  const [answer, setAnswer] = useState<'yes' | 'no' | null>(null);
  const [person, setPerson] = useState(driver?.name ?? '');
  const [method, setMethod] = useState<CarrierApproval['method']>('phone');
  const [saying, setSaying] = useState(false);
  const off = busy || !yourName.trim();

  const call: CallDetails = {
    ...c,
    broker: { ...c.broker, loadId: loadId.trim() },
    rate: { ...c.rate, brokerBaseRate: toNumber(rate), isAllIn: allIn },
    stops: c.stops.map((s) => (s.id === pickup?.id ? { ...s, referenceNumber: pickupNumber.trim() } : s)),
    accessorials: {
      ...c.accessorials,
      ...Object.fromEntries(EXTRAS.map((e) => {
        const text = extras[e.key].trim();
        const saved = c.accessorials[e.key];
        const same = text === (saved.applies === 'no' ? '0' : saved.amount.trim());
        const none = /^\$?0+(\.0+)?$/.test(text);
        return [e.key, { ...c.accessorials[e.key], ...(same ? {} : { amount: none ? '' : text, applies: none ? 'no' : text ? 'yes' : 'unknown' }), ...(e.key === 'detention' ? { freeTimeHours: free.trim() } : {}) }];
      })),
    },
    lumper: { ...c.lumper, expected: lumper },
    tracking: { ...c.tracking, appRequired: app, appName: appName.trim(), checkCallFrequency: calls.trim() },
    terms: { ...terms, paymentTermsDays: toNumber(days), packetRequired: packet, docsNeeded: papers.trim() },
    freight: { ...c.freight, specialHandlingNotes: special.trim() },
  };
  const typed = JSON.stringify(call);
  const [first] = useState(typed);
  useDraft(typed !== first && typed !== JSON.stringify(c) ? { fields: { call, brokerLoadNumber: call.broker.loadId || load.brokerLoadNumber }, reason: 'Call with the broker written down' } : null, onDraft);
  const saidYes = approvalState({ ...load, call }).state === 'approved';
  const stale = !saidYes && load.carrierApproval?.decision === 'approved';
  const total = (c.miles.loadedMiles ?? 0) + (c.miles.deadheadToPickup ?? 0);
  const perMile = call.rate.brokerBaseRate !== null && total ? call.rate.brokerBaseRate / total : null;
  const min = c.rate.carrierMinTargetPerTotalMile;
  const reply: DriverAnswer | null = answer && person.trim() ? { yes: answer === 'yes', person: person.trim(), method } : null;

  if (isExceptionStage(load.stage) && load.stage !== 'problem') {
    return (
      <section className={cardClass}>
        <p className="flex items-center gap-2 text-xl font-bold"><X className="h-6 w-6 text-red-600" aria-hidden="true" /> {load.stage === 'tonu' ? 'They cancelled (TONU)' : 'Not booked'}</p>
        {load.plan?.decision && <p className="mt-1 text-sm">{load.plan.decision.reason || 'No reason written'}. {load.plan.decision.by}, {clock(load.plan.decision.at)}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={off} onClick={onOpenAgain} className={outlineClass}><RotateCcw className="h-4 w-4" aria-hidden="true" /> Open this load again</button>
          <Link href="/loads/new" className={primaryClass}>Look at another load</Link>
        </div>
      </section>
    );
  }

  const booked = isBooked(load);
  const gate = gateFor(call);
  // The driver's yes is given with the Book button itself.
  const needsAnswer = !saidYes && answer !== 'yes';
  const canBook = !gate.stop.length && !needsAnswer && (saidYes || Boolean(reply));

  const reasons = (
    <div className="mt-4 rounded-xl border border-red-300 p-4 dark:border-red-900">
      <p className="mb-3 font-semibold">Why not?</p>
      <div className="flex flex-wrap gap-2">
        {NOT_BOOKED_REASONS.map((r) => <button key={r} type="button" disabled={off} onClick={() => onDontBook(call, r, r === 'Driver said no' ? { yes: false, person: person.trim() || driver?.name || 'Driver', method } : reply)} className={outlineClass}>{r}</button>)}
      </div>
    </div>
  );

  if (booked) {
    return (
      <section className={cardClass}>
        <p className="flex items-center gap-2 text-xl font-bold text-emerald-700 dark:text-emerald-400"><Check className="h-6 w-6" aria-hidden="true" /> Booked{c.rate.brokerBaseRate !== null && ` for ${usd(c.rate.brokerBaseRate)}`}</p>
        {load.plan?.decision && <p className="mt-1 text-sm">{load.plan.decision.by}, {clock(load.plan.decision.at)}</p>}
        {stale && <p role="alert" className="mt-3 font-semibold text-red-700 dark:text-red-400">The load changed after the driver said yes. Ask the driver again.</p>}
        {!saidYes && (
          <div className="mt-4 flex flex-col gap-4">
            <AskDriver driver={driver} text={askText(call)} answer={answer} setAnswer={setAnswer} person={person} setPerson={setPerson} method={method} setMethod={setMethod} />
            <button type="button" disabled={off || !reply?.yes} onClick={() => onBook(call, reply)} className={`${primaryClass} self-start`}>Save the driver’s yes</button>
          </div>
        )}
        <Gate gate={{ stop: [], later: [...gate.stop, ...gate.later] }} onOpenCheck={onOpenCheck} />
        <button type="button" onClick={() => setSaying(!saying)} aria-expanded={saying} className="mt-4 min-h-[44px] text-sm font-semibold text-red-700 hover:underline dark:text-red-400">The load fell off</button>
        {saying && reasons}
      </section>
    );
  }

  return (
    <>
      <section className={cardClass}>
        <h3 className="mb-3 flex flex-wrap items-center justify-between gap-3 text-lg font-bold">1. Agree with the broker {c.broker.phone.trim() && <a href={`tel:${c.broker.phone}`} className={`${buttonClass} bg-emerald-700 text-white hover:bg-emerald-800`}><Phone className="h-4 w-4" aria-hidden="true" /> Call {c.broker.contactName.trim() || 'the broker'}</a>}</h3>
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Tile label="Agreed" value={usd(call.rate.brokerBaseRate)} />
          <Tile label="Per mile" value={usd(perMile, 2)} tone={perMile === null || min === null ? 'plain' : perMile >= min ? 'good' : 'bad'} />
          <Tile label="Minimum per mile" value={usd(min, 2)} />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Agreed rate" unit="$" value={rate} onChange={setRate} numeric />
          <Field label="Load number" value={loadId} onChange={setLoadId} />
          <Field label="Pickup number" value={pickupNumber} onChange={setPickupNumber} />
        </div>
        <h4 className="mb-2 mt-5 font-semibold">Extra pay <span className="text-sm font-normal text-slate-600 dark:text-slate-300">Type 0 if they don’t pay it</span></h4>
        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
          {EXTRAS.map((e) => <Field key={e.key} label={e.label} value={extras[e.key]} placeholder={e.hint} onChange={(v) => setExtras({ ...extras, [e.key]: v })} />)}
          <Field label="Free hours before detention" value={free} placeholder="2" onChange={setFree} numeric />
          <Field label="Pays in" unit="days" value={days} placeholder="30" onChange={setDays} numeric />
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Choice label="Is fuel in the rate?" value={allIn} options={YES_NO} onChange={setAllIn} />
          <Choice label="Is there a lumper to pay?" value={lumper} options={YES_NO} onChange={setLumper} />
          <Choice label="Do they send a carrier packet?" value={packet} options={YES_NO} onChange={setPacket} />
          <Choice label="Do they need a tracking app?" value={app} options={YES_NO} onChange={setApp} />
        </div>
        <MoreDetailsAccordion title="Tracking, papers, special handling">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tracking app" value={appName} placeholder="MacroPoint" onChange={setAppName} />
            <Field label="How often do they want an update?" value={calls} placeholder="Every 4 hours" onChange={setCalls} />
            <Field label="Papers they want" value={papers} placeholder="Signed POD, lumper receipt" onChange={setPapers} />
            <Field label="Special handling" value={special} placeholder="Straps, no touch" onChange={setSpecial} />
          </div>
        </MoreDetailsAccordion>
      </section>

      <section className={cardClass}>
        <h3 className="mb-3 text-lg font-bold">2. Ask the driver</h3>
        {saidYes ? (
          <p className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400"><Check className="h-5 w-5" aria-hidden="true" /> {load.carrierApproval!.carrierPerson} said yes, {clock(load.carrierApproval!.at)}</p>
        ) : (
          <>
            {stale && <p className="mb-3 font-semibold text-amber-800 dark:text-amber-300">The terms changed since the driver’s yes. Ask again.</p>}
            <AskDriver driver={driver} text={askText(call)} answer={answer} setAnswer={setAnswer} person={person} setPerson={setPerson} method={method} setMethod={setMethod} />
          </>
        )}
      </section>

      <section className={cardClass}>
        <h3 className="text-lg font-bold">3. Book it?</h3>
        <Gate gate={gate} onOpenCheck={onOpenCheck} loadId={load.id} />
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <button type="button" disabled={off || !canBook} onClick={() => onBook(call, saidYes ? null : reply)} className="flex min-h-[72px] items-center justify-center gap-3 rounded-xl bg-emerald-700 px-4 text-lg font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 dark:disabled:bg-slate-700 dark:disabled:text-slate-300"><Check className="h-6 w-6" aria-hidden="true" /> Book the load</button>
          <button type="button" disabled={off} aria-expanded={saying} onClick={() => setSaying(!saying)} className="flex min-h-[72px] items-center justify-center gap-3 rounded-xl border-2 border-red-600 px-4 text-lg font-bold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/40"><X className="h-6 w-6" aria-hidden="true" /> Don’t book</button>
        </div>
        {!canBook && !gate.stop.length && <p className="mt-2 text-sm">{answer === 'no' ? 'The driver said no.' : answer === 'yes' ? 'Type who said yes.' : 'Ask the driver first.'}</p>}
        {saying && reasons}
        <button type="button" disabled={off} onClick={() => onSaveTerms(call)} className="mt-3 min-h-[44px] text-sm font-semibold text-blue-700 hover:underline disabled:opacity-50 dark:text-blue-300">Save and decide later</button>
      </section>
    </>
  );
}

const METHODS: { value: CarrierApproval['method']; label: string }[] = [{ value: 'phone', label: 'Phone' }, { value: 'text', label: 'Text' }, { value: 'email', label: 'Email' }, { value: 'in_person', label: 'In person' }];

function AskDriver({ driver, text, answer, setAnswer, person, setPerson, method, setMethod }: { driver: { name: string; phone: string } | null; text: string; answer: 'yes' | 'no' | null; setAnswer: (v: 'yes' | 'no') => void; person: string; setPerson: (v: string) => void; method: CarrierApproval['method']; setMethod: (v: CarrierApproval['method']) => void }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">{text}</p>
      <div className="flex flex-wrap gap-2">
        {driver?.phone && <a href={`tel:${driver.phone}`} className={outlineClass}><Phone className="h-4 w-4" aria-hidden="true" /> Call {driver.name}</a>}
        <CopyButton text={text} label="Copy the text" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Choice label="Do they want it?" value={answer} options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} onChange={setAnswer} />
        <Field label="Who answered?" value={person} placeholder="Name of the driver or owner" onChange={setPerson} />
      </div>
      <Choice label="How did you ask?" value={method} options={METHODS} onChange={setMethod} />
    </div>
  );
}

function Gate({ gate, onOpenCheck, loadId }: { gate: BookGate; onOpenCheck: () => void; loadId?: string }) {
  return (
    <>
      {gate.stop.length > 0 && (
        <div role="alert" className="mt-3 rounded-xl border border-red-300 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/40">
          <p className="mb-2 flex items-center gap-2 font-bold text-red-800 dark:text-red-300"><TriangleAlert className="h-5 w-5" aria-hidden="true" /> Fix {gate.stop.length === 1 ? 'this' : `these ${gate.stop.length}`} before booking</p>
          <ul className="flex flex-col gap-2 text-sm">{gate.stop.map((s) => <li key={s.id}><strong>{s.text}</strong><span className="block">{s.fix}</span></li>)}</ul>
          <div className="mt-3 flex flex-wrap gap-2">
            {loadId && <Link href={`/loads/${loadId}/edit`} className={outlineClass}>Edit load</Link>}
            <button type="button" onClick={onOpenCheck} className={outlineClass}>Open booking check</button>
          </div>
        </div>
      )}
      {gate.later.length > 0 && (
        <details className="mt-3">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-semibold text-amber-800 dark:text-amber-300">{gate.later.length} to finish before the truck goes</summary>
          <ul className="flex flex-col gap-2 pb-2 text-sm">{gate.later.map((s) => <li key={s.id}><strong>{s.text}</strong><span className="block text-slate-600 dark:text-slate-300">{s.fix}</span></li>)}</ul>
          <button type="button" onClick={onOpenCheck} className={outlineClass}>Open booking check</button>
        </details>
      )}
    </>
  );
}
