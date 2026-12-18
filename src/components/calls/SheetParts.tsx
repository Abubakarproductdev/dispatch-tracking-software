'use client';

/** The parts of a call sheet: the boxes to fill in, the replies to pick, and what to say back. */
import type { ReactNode } from 'react';
import type { CallField, ScriptContext } from '@/lib/calls/engine';
import { pickedReply, sayText, shownFields, type SheetQuestion, type SheetReply, type SheetState } from '@/lib/calls/sheet';
import type { CallData } from '@/types/call';
import { CallFieldInput, chipClass } from './CallFieldInput';

export interface SheetTools {
  state: SheetState;
  ctx: ScriptContext;
  onData: (patch: CallData) => void;
  onChoose: (q: SheetQuestion, replyId: string) => void;
  /** Something extra above the boxes of a question. */
  panel?: (q: SheetQuestion) => ReactNode;
  /** A main question, by id: for the ones a reply carries on with (`then`). */
  main?: (id: string) => SheetQuestion | undefined;
}

export function FieldGrid({ prefix, fields, data, onData }: { prefix: string; fields: CallField[]; data: CallData; onData: (patch: CallData) => void }) {
  if (fields.length === 0) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((f) => (
        <CallFieldInput key={f.key} idPrefix={prefix} field={f} data={data} hideLabel={fields.length === 1 && f.type !== 'datetime'} onChange={(v) => onData({ [f.key]: v })} />
      ))}
    </div>
  );
}

/** What to say back, the boxes of this reply and its follow-up questions. */
export function ReplyBody({ q, reply, tools }: { q: SheetQuestion; reply: SheetReply; tools: SheetTools }) {
  const { state, ctx, onData } = tools;
  const say = sayText(reply.say, state.data, ctx);
  return (
    <div aria-live="polite" className="space-y-4 empty:hidden">
      {say && <p className="text-base font-medium text-blue-800 dark:text-blue-300">{say}</p>}
      <FieldGrid prefix={`${q.id}-${reply.id}`} fields={shownFields(reply.fields, state.data)} data={state.data} onData={onData} />
      {[...(reply.ask ?? []), ...(reply.then ?? []).flatMap((id) => tools.main?.(id) ?? [])].map((f) => (
        <div key={f.id} id={reply.then?.includes(f.id) ? `ask-${f.id}` : undefined} className="scroll-mt-4 space-y-3 border-l-2 border-slate-200 pl-4 dark:border-slate-700">
          <h3 className="text-base font-semibold">{sayText(f.say, state.data, ctx)}</h3>
          <QuestionBody q={f} tools={tools} />
        </div>
      ))}
    </div>
  );
}

export function QuestionBody({ q, tools }: { q: SheetQuestion; tools: SheetTools }) {
  const { state, ctx, onData, onChoose, panel } = tools;
  const reply = pickedReply(q, state.path);
  return (
    <div className="space-y-4">
      {panel?.(q)}
      <FieldGrid prefix={q.id} fields={shownFields(q.fields, state.data)} data={state.data} onData={onData} />
      {q.replies && (
        <div role="group" aria-label={sayText(q.say, state.data, ctx)} className="flex flex-wrap gap-2">
          {q.replies.map((r) => (
            <button key={r.id} type="button" aria-pressed={reply?.id === r.id} onClick={() => onChoose(q, r.id)} className={`${chipClass(reply?.id === r.id)} min-h-[44px]`}>
              {r.label}
            </button>
          ))}
        </div>
      )}
      {reply && <ReplyBody q={q} reply={reply} tools={tools} />}
    </div>
  );
}
