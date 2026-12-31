'use client';

import { AnswerCard, Filters, RouteCard, useAnswer } from './Answer';
import { LoadForm } from './LoadForm';
import { NewLoadButton, RemoveLoad, StepPage, useLoad } from './parts';

export function FindStep() {
  const { load } = useLoad();
  const answer = useAnswer();
  return (
    <StepPage slug="find-loads" needsLoad action={load && <NewLoadButton quiet />}>
      {load && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="order-2 flex flex-col gap-4 lg:order-1">
            <LoadForm key={load.id} load={load} />
            <div className="flex justify-end"><RemoveLoad load={load} /></div>
          </div>
          <div className="order-1 flex flex-col gap-4 lg:order-2">
            {answer && <AnswerCard answer={answer} />}
            <RouteCard key={load.id} />
            {answer && <Filters answer={answer} />}
          </div>
        </div>
      )}
    </StepPage>
  );
}
