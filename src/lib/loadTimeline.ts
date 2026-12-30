/**
 * Turns the change log and the notes of a load into one readable timeline.
 */
import type { ActivityEntry } from '@/lib/db';
import type { CheckMark, LoadPlan, RouteCheck, LoadStage, TaskMark, TimelineNote } from '@/types/loadRecord';
import { stageLabel } from '@/lib/loads';
import { checkLabel } from '@/lib/loadStages';
import { MAIN_MARK, MAIN_STEPS } from '@/lib/mainSteps';
import { TASK_STATUS_LABELS, taskName } from '@/lib/loadWorkflow';

const tickName = (id: string) => MAIN_STEPS.find((s) => `${MAIN_MARK}${s.id}` === id)?.title ?? checkLabel(id);

export interface TimelineItem {
  id: string;
  at: string;
  kind: TimelineNote['kind'] | 'change';
  with?: TimelineNote['with'];
  by: string;
  title: string;
  lines: string[];
  reason: string | null;
}

const FIELD_LABELS: Record<string, string> = {
  stage: 'Stage',
  carrierId: 'Carrier',
  truckId: 'Truck',
  driverId: 'Driver',
  brokerId: 'Broker',
  call: 'Call details',
  brokerLoadNumber: 'Load #',
};

/** Fields that are shown another way (or are internal) and are not listed as changes. */
const HIDDEN_FIELDS = new Set(['timeline', 'stageBeforeException', 'carrierName', 'truckLabel', 'brokerName', 'callDeskDraftId', 'dispatcherName']);

function describeChange(field: string, from: unknown, to: unknown): string[] {
  if (field === 'stage') return [`Stage: ${from ? stageLabel(from as LoadStage) : '—'} → ${stageLabel(to as LoadStage)}`];
  if (field === 'checks') {
    const before = (from ?? {}) as Record<string, CheckMark>;
    const after = (to ?? {}) as Record<string, CheckMark>;
    const lines: string[] = [];
    for (const id of Object.keys(after)) if (!before[id]) lines.push(`Ticked: ${tickName(id)}`);
    for (const id of Object.keys(before)) if (!after[id]) lines.push(`Unticked: ${tickName(id)}`);
    return lines;
  }
  if (field === 'tasks') {
    const before = (from ?? {}) as Record<string, TaskMark>;
    const after = (to ?? {}) as Record<string, TaskMark>;
    return Object.keys(after).flatMap((id) => {
      const a = before[id];
      const b = after[id];
      const lines: string[] = [];
      if ((a?.status ?? null) !== b.status) lines.push(`${taskName(id)}: ${b.status ? TASK_STATUS_LABELS[b.status] : 'open again'}`);
      if ((a?.person ?? '') !== b.person) lines.push(`${taskName(id)}: done by ${b.person || 'the usual person'}`);
      if ((a?.dueAt ?? null) !== b.dueAt) lines.push(`${taskName(id)}: reminder ${b.dueAt ? 'set' : 'cleared'}`);
      if ((a?.notes ?? '') !== b.notes) lines.push(`${taskName(id)}: note “${b.notes || 'removed'}”`);
      return lines;
    });
  }
  if (field === 'hos') return ['Driver’s hours written down'];
  if (field === 'plan') {
    const before = (from as LoadPlan | null)?.decision;
    const after = (to as LoadPlan | null)?.decision;
    if (after && after.at !== before?.at) return [after.result === 'booked' ? 'Load booked' : `Not booked: ${after.reason}`];
    return ['Route and rate plan updated'];
  }
  if (field === 'call') return ['Call details updated from the Call Desk'];
  if (field === 'carrierApproval') return ['Carrier OK recorded'];
  if (field === 'rcCheck') return ['Rate confirmation check updated'];
  if (field === 'driverSheet') return ['Driver dispatch sheet updated'];
  if (field === 'routeCheck') return [(to as RouteCheck | null)?.result === 'different' ? 'Driver’s truck GPS shows another way' : 'Driver checked the route on the truck GPS'];
  if (field === 'tracking') return ['Tracking updated'];
  return [`${FIELD_LABELS[field] ?? field} changed`];
}

export function buildTimeline(
  activity: ActivityEntry[],
  notes: TimelineNote[],
  names: { carriers: Record<string, string>; trucks: Record<string, string>; drivers: Record<string, string> }
): TimelineItem[] {
  const items: TimelineItem[] = notes.map((n) => ({
    id: n.id,
    at: n.at,
    kind: n.kind,
    by: n.by,
    with: n.with,
    title: `${n.kind === 'call' ? 'Call' : n.kind === 'message' ? 'Message' : 'Note'}${n.with && n.with !== 'other' ? ` with ${n.with}` : ''}`,
    lines: [...(n.taskId ? [`About: ${taskName(n.taskId)}`] : []), n.text],
    reason: null,
  }));

  for (const entry of activity) {
    if (entry.action === 'created') {
      items.push({ id: entry.id, at: entry.at, kind: 'change', by: '', title: 'Load created', lines: [], reason: entry.reason });
      continue;
    }
    if (entry.action === 'deleted') {
      items.push({ id: entry.id, at: entry.at, kind: 'change', by: '', title: 'Load deleted', lines: [], reason: entry.reason });
      continue;
    }
    const lines = entry.changes
      .filter((c) => !HIDDEN_FIELDS.has(c.field))
      .flatMap((c) => {
        const lookup = c.field === 'carrierId' ? names.carriers : c.field === 'truckId' ? names.trucks : c.field === 'driverId' ? names.drivers : null;
        if (lookup) {
          const show = (v: unknown) => (typeof v === 'string' && v ? lookup[v] ?? 'a removed record' : 'none');
          return [`${FIELD_LABELS[c.field]}: ${show(c.from)} → ${show(c.to)}`];
        }
        return describeChange(c.field, c.from, c.to);
      });
    if (lines.length === 0) continue; // only a note was added: the note itself is shown
    items.push({ id: entry.id, at: entry.at, kind: 'change', by: '', title: 'Change', lines, reason: entry.reason });
  }

  return items.sort((a, b) => b.at.localeCompare(a.at));
}
