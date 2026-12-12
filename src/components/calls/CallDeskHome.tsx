import Link from 'next/link';
import { Building2, Headset, UserCheck, UserPlus, type LucideIcon } from 'lucide-react';

const choice =
  'flex min-h-40 flex-col justify-center gap-3 rounded-xl border border-slate-200 bg-white p-6 hover:border-blue-600 hover:bg-blue-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800';

export function ChoiceBody({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <>
      <Icon className="h-7 w-7 text-blue-600 dark:text-blue-400" aria-hidden="true" />
      <span className="text-xl font-semibold">{title}</span>
      <span className="text-sm text-slate-600 dark:text-slate-400">{text}</span>
    </>
  );
}

/** First screen of the Call Desk: who are you calling? */
export function CallDeskHome() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-10 sm:px-6">
      <h1 className="mb-6 text-2xl font-semibold">Who are you calling?</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <Link href="/call-desk/carriers" className={choice}>
          <ChoiceBody icon={Headset} title="Calling Carriers" text="Owner-operators and fleets: new ones, or the ones you work with." />
        </Link>
        <Link href="/call-desk/brokers" className={choice}>
          <ChoiceBody icon={Building2} title="Calling Brokers" text="Ask about a load, negotiate the rate and check the route." />
        </Link>
      </div>
    </main>
  );
}

export { choice as choiceClass, UserCheck, UserPlus };
