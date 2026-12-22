/**
 * Today's work: everything the dispatcher should look at, worked out from the saved records.
 * No file or network access here, so it is easy to test.
 */
import type { Broker } from '@/types/broker';
import type { CallRecord } from '@/types/call';
import type { Carrier } from '@/types/carrier';
import type { DocumentRecord } from '@/types/document';
import type { Driver } from '@/types/fleet';
import type { Invoice } from '@/types/invoice';
import type { LoadRecord, LoadStage, TrackingStatus } from '@/types/loadRecord';
import type { Problem } from '@/types/problem';
import { withBrokerDefaults } from '@/lib/brokers';
import { openFollowUps } from '@/lib/calls/outcomes';
import { getWorkflow } from '@/lib/loadWorkflow';
import { isMarked, mainStepOf } from '@/lib/mainSteps';
import { approvalState, rcState, stageIndex, zonedToUtc } from '@/lib/booking';
import { DOCUMENT_LABELS, EXPIRING_DOCUMENTS, daysUntil } from '@/lib/carrierReadiness';
import { DOC_TYPE_LABELS, docState, isUsable } from '@/lib/documents';
import { balance, invoiceState, invoiceTotal, isInvoiceOverdue } from '@/lib/invoices';
import { isOpen, isOverdue } from '@/lib/problems';
import { checkCallStatus } from '@/lib/tracking';

export interface DashItem {
  id: string;
  title: string;
  detail: string;
  href: string;
  /** Red = needs action now. */
  urgent?: boolean;
}

export interface Dashboard {
  callBacks: DashItem[];
  lateTasks: DashItem[];
  waitingCarrierOk: DashItem[];
  rcToCheck: DashItem[];
  pickups: { within2: DashItem[]; within4: DashItem[]; within12: DashItem[] };
  noUpdate: DashItem[];
  openProblems: DashItem[];
  deliveredNoPod: DashItem[];
  invoicesNotSent: DashItem[];
  invoicesOverdue: DashItem[];
  expiring: DashItem[];
  numbers: { loadsThisWeek: number; grossRevenue: number; avgRatePerMile: number | null; milesCounted: number; owed: number };
}

const HOUR = 3_600_000;
const CLOSED: LoadStage[] = ['cancelled', 'carrier_rejected', 'tonu'];
const officeStage = (l: LoadRecord): LoadStage => (l.stage === 'problem' ? (l.stageBeforeException ?? 'found') : l.stage);
const TRIP_STAGE: Partial<Record<TrackingStatus, LoadStage>> = { going_to_pickup: 'going_to_pickup', at_pickup: 'going_to_pickup', loaded: 'loaded', in_transit: 'in_transit', at_delivery: 'in_transit', delivered: 'delivered' };

/** Where the load is: the office stage, or what the driver reported when the truck is further than the paperwork. */
export function realStage(l: LoadRecord): LoadStage {
  const office = officeStage(l);
  if (CLOSED.includes(office)) return office;
  return (l.tracking?.updates ?? []).reduce((best, u) => {
    const trip = TRIP_STAGE[u.status];
    return trip && stageIndex(trip) > stageIndex(best) ? trip : best;
  }, office);
}
const loadName = (l: LoadRecord) => `Load ${l.brokerLoadNumber || '(no #)'}`;
const route = (l: LoadRecord) => {
  const s = l.call.stops;
  const city = (x: (typeof s)[number] | undefined) => (x ? [x.city, x.state].filter((v) => v.trim()).join(', ') || '?' : '?');
  return `${city(s[0])} → ${city(s[s.length - 1])}`;
};
const hoursText = (ms: number) => (ms < HOUR ? `${Math.max(0, Math.round(ms / 60_000))} min` : `${(ms / HOUR).toFixed(1)} h`);

/** Monday 00:00 to next Monday 00:00 (local dates) of the week that contains `today`. */
export function weekRange(today: string): { from: string; to: string } {
  const d = new Date(`${today}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  const from = new Date(d.getTime() - dow * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(d.getTime() + (7 - dow) * 86_400_000).toISOString().slice(0, 10);
  return { from, to };
}

export function buildDashboard(
  data: { loads: LoadRecord[]; problems: Problem[]; invoices: Invoice[]; documents: DocumentRecord[]; carriers: Carrier[]; drivers: Driver[]; calls?: CallRecord[]; brokers?: Broker[] },
  now: number,
  today: string
): Dashboard {
  const live = data.loads.filter((l) => !CLOSED.includes(l.stage));
  const href = (l: LoadRecord) => `/loads/${l.id}`;
  const invoiceOf = (l: LoadRecord) => data.invoices.find((i) => i.loadId === l.id);
  const docsOf = (l: LoadRecord) => data.documents.filter((d) => d.ownerType === 'load' && d.ownerId === l.id);

  const soonText = (at: number) => new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  // Calls promised for today or already late.
  const callBacks = openFollowUps(data.calls ?? [])
    .filter((c) => Date.parse(c.followUpAt!) - now < 12 * HOUR)
    .map((c) => {
      const at = Date.parse(c.followUpAt!);
      return { id: c.id, title: c.title, detail: at <= now ? `was due ${soonText(at)}` : `at ${soonText(at)}`, href: c.kind === 'broker' ? '/call-desk/brokers' : c.kind === 'cold_call' ? '/cold-call' : '/call-desk/carriers', urgent: at <= now };
    });

  // Steps of a load that are past their time, or that someone marked as needing attention.
  const lateTasks = live.flatMap((l) => {
    const broker = data.brokers?.find((b) => b.id === l.brokerId);
    const invoice = invoiceOf(l);
    const sent = l.driverSheet?.versions.at(-1);
    const sheet = !sent ? ('not_sent' as const) : l.driverSheet?.acknowledgedVersion === sent.version ? ('acknowledged' as const) : ('sent' as const);
    const pays = data.carriers.find((c) => c.id === l.carrierId)?.usesFactoring;
    const flow = getWorkflow({ load: l, payTo: pays === 'yes' ? 'factoring' : pays === 'no' ? 'direct' : null, broker: broker ? withBrokerDefaults(broker) : null, docs: docsOf(l), sheet, invoice: invoice ? { state: invoiceState(invoice), dueDate: invoice.dueDate } : null, now });
    const marked = flow.steps.flatMap((s) => s.tasks).filter((t) => !t.done && t.mark?.status === 'attention' && t.status !== 'delayed');
    // Only what matters for where the load is now. Things missed earlier are listed on the load itself.
    const tasks = [...flow.delayed, ...marked].filter((t) => t.step >= flow.current && !isMarked(l, mainStepOf(t.id)));
    if (tasks.length === 0) return [];
    return [{ id: l.id, title: `${loadName(l)}: ${tasks[0].name}`, detail: `${tasks[0].dueAt !== null ? `was due ${soonText(tasks[0].dueAt)}` : 'needs attention'}${tasks.length > 1 ? ` · and ${tasks.length - 1} more` : ''}`, href: href(l), urgent: true }];
  });

  const waitingCarrierOk = live
    .filter((l) => {
      const st = realStage(l);
      if (st === 'waiting_carrier_ok') return true;
      // A booked load whose terms changed after the carrier said yes also needs the carrier again.
      return stageIndex(st) >= stageIndex('booked') && stageIndex(st) < stageIndex('delivered') && approvalState(l).state === 'stale';
    })
    .map((l) => {
      const a = approvalState(l);
      return { id: l.id, title: loadName(l), detail: `${route(l)} · ${l.carrierName || 'no carrier'}${a.state === 'stale' ? ' · terms changed: ask again' : ''}`, href: href(l), urgent: a.state === 'stale' };
    });

  const rcToCheck = live
    .filter((l) => officeStage(l) === 'rc_check' && rcState(l).state !== 'ok')
    .map((l) => {
      const r = rcState(l);
      return { id: l.id, title: loadName(l), detail: r.state === 'not_received' ? 'RC not received yet' : r.state === 'wrong' ? 'RC has mistakes: correction asked?' : r.state === 'stale' ? 'Load changed: check a revised RC' : 'Check every line', href: href(l), urgent: r.state === 'wrong' };
    });

  const pickups = { within2: [] as DashItem[], within4: [] as DashItem[], within12: [] as DashItem[] };
  for (const l of live) {
    const st = realStage(l);
    if (stageIndex(st) < stageIndex('waiting_carrier_ok') || stageIndex(st) > stageIndex('going_to_pickup')) continue;
    const p = l.call.stops.find((s) => s.type === 'pickup');
    if (!p?.date) continue;
    const at = zonedToUtc(p.date, p.startTime || '00:00', p.timeZone);
    const left = at - now;
    if (left < -2 * HOUR || left > 12 * HOUR) continue;
    const notReady = stageIndex(st) < stageIndex('booked');
    const item = { id: l.id, title: loadName(l), detail: `${left < 0 ? `pickup started ${hoursText(-left)} ago` : `pickup in ${hoursText(left)}`}${p.timeZone ? '' : ' (time zone unknown)'} · ${route(l)}${notReady ? ' · NOT BOOKED YET' : ''}`, href: href(l), urgent: notReady || left < 2 * HOUR };
    (left <= 2 * HOUR ? pickups.within2 : left <= 4 * HOUR ? pickups.within4 : pickups.within12).push(item);
  }

  const noUpdate = live
    .map((l) => ({ l, cc: checkCallStatus({ ...l, tracking: l.tracking ?? null }, new Date(now), l.updatedAt) }))
    .filter(({ l, cc }) => {
      if (cc.state === 'not_needed') return false;
      const last = l.tracking?.updates.at(-1)?.at ?? l.updatedAt;
      return cc.state === 'overdue' || now - new Date(last).getTime() >= 4 * HOUR;
    })
    .map(({ l }) => {
      const last = l.tracking?.updates.at(-1)?.at;
      return { id: l.id, title: loadName(l), detail: last ? `last update ${hoursText(now - new Date(last).getTime())} ago` : 'no tracking update yet', href: href(l), urgent: true };
    });

  const sev = { critical: 0, action: 1, waiting: 2 };
  const openProblems = data.problems
    .filter(isOpen)
    .sort((a, b) => sev[a.severity] - sev[b.severity] || (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9'))
    .map((p) => ({
      id: p.id,
      title: p.title,
      detail: `${p.loadNumber ? `Load ${p.loadNumber} · ` : ''}${p.owner || 'no owner'}${isOverdue(p, now) ? ' · OVERDUE' : p.dueAt ? ` · due ${new Date(p.dueAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : ''}`,
      href: `/problems?id=${p.id}`,
      urgent: p.severity === 'critical' || isOverdue(p, now),
    }));

  const deliveredNoPod = live
    .filter((l) => stageIndex(realStage(l)) >= stageIndex('delivered') && realStage(l) !== 'paid' && !isUsable(docState(docsOf(l), 'pod')))
    .map((l) => ({ id: l.id, title: loadName(l), detail: docState(docsOf(l), 'pod') === 'needs_replacement' ? 'POD unreadable: needs replacement' : 'Delivered / POD pending', href: href(l), urgent: true }));

  const invoicesNotSent = live
    .filter((l) => realStage(l) === 'delivered' && (!invoiceOf(l) || invoiceState(invoiceOf(l)!) === 'draft'))
    .map((l) => ({ id: l.id, title: loadName(l), detail: invoiceOf(l) ? `Invoice ${invoiceOf(l)!.invoiceNumber} not sent` : 'No invoice yet', href: href(l) }));

  const invoicesOverdue = data.invoices
    .filter((i) => isInvoiceOverdue(i, today) || invoiceState(i) === 'short_paid')
    .map((i) => ({
      id: i.id,
      title: `Invoice ${i.invoiceNumber}`,
      detail: `${i.brokerName || 'broker unknown'} · $${balance(i).toLocaleString('en-US', { minimumFractionDigits: 2 })} owed · ${invoiceState(i) === 'short_paid' ? 'short paid' : `due ${i.dueDate}`}`,
      href: `/loads/${i.loadId}`,
      urgent: true,
    }));

  // Expiring in the next 30 days (or already expired).
  const expiring: DashItem[] = [];
  const soon = (date: string | null) => date !== null && daysUntil(date, today) <= 30;
  const when = (date: string) => {
    const d = daysUntil(date, today);
    return d < 0 ? `EXPIRED ${-d} day${d === -1 ? '' : 's'} ago` : d === 0 ? 'expires today' : `expires in ${d} day${d === 1 ? '' : 's'}`;
  };
  for (const c of data.carriers) {
    for (const t of EXPIRING_DOCUMENTS) {
      const doc = c.documents?.[t];
      if (doc && doc.status !== 'missing' && doc.status !== 'requested' && soon(doc.expiresOn)) {
        expiring.push({ id: `${c.id}-${t}`, title: `${c.companyName}: ${DOCUMENT_LABELS[t]}`, detail: when(doc.expiresOn as string), href: '/carriers', urgent: daysUntil(doc.expiresOn as string, today) < 7 });
      }
    }
  }
  for (const d of data.documents) {
    if (soon(d.expiresOn) && d.status !== 'needs_replacement') {
      expiring.push({ id: d.id, title: `${DOC_TYPE_LABELS[d.type]} (${d.ownerType})`, detail: `${d.fileName} · ${when(d.expiresOn as string)}`, href: d.ownerType === 'load' ? `/loads/${d.ownerId}` : d.ownerType === 'broker' ? '/brokers' : d.ownerType === 'carrier' ? '/carriers' : '/drivers-trucks', urgent: daysUntil(d.expiresOn as string, today) < 7 });
    }
  }
  for (const dr of data.drivers) {
    for (const [label, date] of [
      ['CDL', dr.cdlExpiresOn],
      ['Medical card', dr.medicalCardExpiresOn],
    ] as const) {
      if (soon(date)) expiring.push({ id: `${dr.id}-${label}`, title: `${dr.name}: ${label}`, detail: when(date as string), href: '/drivers-trucks', urgent: daysUntil(date as string, today) < 7 });
    }
  }
  expiring.sort((a, b) => Number(b.urgent ?? false) - Number(a.urgent ?? false));

  // Simple numbers for this week (by first pickup date; booked or later; not cancelled).
  const { from, to } = weekRange(today);
  const week = live.filter((l) => {
    const p = l.call.stops.find((s) => s.type === 'pickup')?.date ?? '';
    return p >= from && p < to && stageIndex(realStage(l)) >= stageIndex('booked');
  });
  const grossRevenue = week.reduce((s, l) => s + (invoiceOf(l) ? invoiceTotal(invoiceOf(l)!) : (l.call.rate.brokerBaseRate ?? 0)), 0);
  const withMiles = week.filter((l) => l.call.miles.loadedMiles && l.call.rate.brokerBaseRate !== null);
  const miles = withMiles.reduce((s, l) => s + (l.call.miles.loadedMiles ?? 0), 0);
  const rateSum = withMiles.reduce((s, l) => s + (l.call.rate.brokerBaseRate ?? 0), 0);
  const owed = data.invoices.filter((i) => invoiceState(i) !== 'draft').reduce((s, i) => s + Math.max(0, balance(i)), 0);

  return {
    callBacks,
    lateTasks,
    waitingCarrierOk,
    rcToCheck,
    pickups,
    noUpdate,
    openProblems,
    deliveredNoPod,
    invoicesNotSent,
    invoicesOverdue,
    expiring,
    numbers: { loadsThisWeek: week.length, grossRevenue: Math.round(grossRevenue * 100) / 100, avgRatePerMile: miles ? Math.round((rateSum / miles) * 100) / 100 : null, milesCounted: miles, owed: Math.round(owed * 100) / 100 },
  };
}
