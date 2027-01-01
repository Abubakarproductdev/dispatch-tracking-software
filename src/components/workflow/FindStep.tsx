'use client';

import { AnswerCard, Filters, RouteCard, useAnswer } from './Answer';
import { AreaCard } from './Ai';
import { cardClass } from '@/components/ui/fields';
import { DeleteLoad } from '@/components/workspace/Deletes';
import { LoadForm } from './LoadForm';
import { LoadList, NewLoadButton, StepPage, useLoad } from './parts';

export function FindStep() {
  const { load, loads } = useLoad();
  const answer = useAnswer();
  return (
    <StepPage slug="find-loads" needsLoad action={load && <NewLoadButton quiet />}>
      {load && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="order-2 flex flex-col gap-4 lg:order-1">
            <LoadForm key={load.id} load={load} />
            <div className="flex justify-end"><DeleteLoad load={load} /></div>
            <details className={cardClass}>
              <summary className="cursor-pointer font-bold">All loads ({loads.length})</summary>
              <div className="mt-3"><LoadList /></div>
            </details>
          </div>
          <div className="order-1 flex flex-col gap-4 lg:order-2">
            {answer && <AnswerCard answer={answer} />}
            <RouteCard key={load.id} />
            {answer && <AreaCard key={`${load.id}-area`} input={answer.input} />}
            {answer && <Filters answer={answer} />}
          </div>
        </div>
      )}
    </StepPage>
  );
}
