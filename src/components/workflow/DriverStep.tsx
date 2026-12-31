'use client';

import { useState } from 'react';
import { Check, Phone, X } from 'lucide-react';
import { buttonClass, cardClass, fieldClass } from '@/components/ui/fields';
import { driverOffer, offerText } from '@/lib/paperwork';
import { CopyButton, Facts, NextStep, StepPage, linkClass, quietClass, useLoad } from './parts';

/** Short on purpose: the broker is on hold. */
export function DriverStep() {
  const { load, driver, change } = useLoad();
  const [withPay, setWithPay] = useState(false);
  if (!load) return <StepPage slug="driver-confirmation" needsLoad>{null}</StepPage>;
  const said = load.flow!.driver;
  const rate = load.call.rate.brokerBaseRate;
  const rows = driverOffer(load, withPay && rate !== null ? `$${rate.toLocaleString('en-US')}` : '');
  const say = (answer: 'accepted' | 'rejected') => change((l) => ({ flow: { ...l.flow!, driver: { ...l.flow!.driver, answer: l.flow!.driver.answer === answer ? null : answer, at: new Date().toISOString() } } }));
  const big = `${buttonClass} min-h-[64px] flex-1 !text-lg`;
  return (
    <StepPage slug="driver-confirmation" needsLoad>
      <div className="mx-auto flex max-w-xl flex-col gap-4">
        <section className={cardClass}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold">{driver?.name.trim() || 'Driver unknown'}</p>
            {driver?.phone.trim() && <a href={`tel:${driver.phone.replace(/[^\d+]/g, '')}`} className={`inline-flex min-h-[44px] items-center gap-1.5 ${linkClass}`}><Phone className="h-4 w-4" aria-hidden /> {driver.phone}</a>}
          </div>
          <Facts rows={rows} />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <CopyButton text={offerText(rows)} label="Copy to send" />
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={withPay} onChange={() => setWithPay(!withPay)} className="h-5 w-5 accent-blue-600" /> Show the rate</label>
          </div>
        </section>
        <div className="flex gap-3">
          <button type="button" aria-pressed={said.answer === 'accepted'} onClick={() => say('accepted')} className={`${big} ${said.answer === 'accepted' ? 'bg-emerald-700 text-white' : 'border-2 border-emerald-700 text-emerald-800 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40'}`}><Check className="h-6 w-6" aria-hidden /> Accepted</button>
          <button type="button" aria-pressed={said.answer === 'rejected'} onClick={() => say('rejected')} className={`${big} ${said.answer === 'rejected' ? 'bg-red-700 text-white' : 'border-2 border-red-700 text-red-800 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/40'}`}><X className="h-6 w-6" aria-hidden /> Rejected</button>
        </div>
        {said.answer && said.at && <p role="status" className={quietClass}>{said.answer === 'accepted' ? 'Accepted' : 'Rejected'} {new Date(said.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.</p>}
        <label className="block text-sm font-medium"><span className="mb-1 block">Notes</span><textarea rows={3} value={said.notes} placeholder={said.answer === 'rejected' ? 'Why not?' : ''} onChange={(e) => { const notes = e.target.value; change((l) => ({ flow: { ...l.flow!, driver: { ...l.flow!.driver, notes } } })); }} className={fieldClass} /></label>
        {said.answer === 'rejected' ? (
          <div className="flex flex-wrap gap-3"><NextStep slug="call-broker" label="Back to the broker" /><NextStep slug="find-loads" label="Look for another load" strong={false} /></div>
        ) : <NextStep slug="carrier-setup" strong={said.answer === 'accepted'} />}
      </div>
    </StepPage>
  );
}
