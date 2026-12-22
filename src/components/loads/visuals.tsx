'use client';

import { useState } from 'react';
import {
  AppWindow, BadgeCheck, Banknote, CalendarClock, Check, ClipboardList, CloudSun, Copy, CreditCard, FileCheck2, FileDown, FilePenLine, FileSearch, FolderCheck, FolderOpen, Gauge, Handshake,
  Hash, IdCard, MapPin, MessageSquareReply, Navigation, Package, PackageCheck, PackageOpen, PenLine, Phone, Radar, Receipt, RefreshCw, Route, Scale, Search, Send,
  ShieldCheck, Signature, SquareParking, Stamp, ThumbsUp, Timer, Truck, Undo2, UserRound, Wallet, type LucideIcon,
} from 'lucide-react';
import type { MainStep, MainStepId, SessionId } from '@/lib/mainSteps';

export const SESSION_ICONS: Record<SessionId, LucideIcon> = { book: Handshake, move: Truck, paid: Wallet };

export const STEP_ICONS: Record<MainStepId, LucideIcon> = {
  load: Package, route_time: Route, rate: Gauge, check: ShieldCheck, call: Phone,
  packet: FolderOpen, rate_con: Signature, brief: ClipboardList, pickup: Truck, bol: PackageOpen, track: Radar, delivery: PackageCheck,
  invoice: Receipt, send: Send, money: Banknote, close: FolderCheck,
};

/** How each step is done, as three or four small pictures. */
export const STEP_HOW: Record<MainStepId, [LucideIcon, string][]> = {
  load: [[MapPin, 'From and to'], [CalendarClock, 'Dates and times'], [Scale, 'Weight and freight'], [Truck, 'Pick the truck']],
  route_time: [[Timer, 'Enough time?'], [Route, 'Best way'], [CloudSun, 'Weather']],
  rate: [[Gauge, 'Pay per mile'], [Wallet, 'Profit'], [Search, 'What the lane pays'], [RefreshCw, 'Next load there?']],
  check: [[IdCard, 'MC active'], [ShieldCheck, 'Bond'], [CreditCard, 'Pays on time']],
  call: [[Phone, 'Call the broker'], [FilePenLine, 'Write the terms'], [UserRound, 'Ask the driver'], [ThumbsUp, 'Book or not']],
  packet: [[FileDown, 'Broker sends it'], [FilePenLine, 'Fill it in'], [IdCard, 'Add W-9, insurance, MC'], [Send, 'Send back']],
  rate_con: [[FileDown, 'Broker sends it'], [FileSearch, 'Check every line'], [PenLine, 'Carrier signs'], [Send, 'Send back']],
  brief: [[Hash, 'Pickup number'], [ClipboardList, 'Send the sheet'], [MessageSquareReply, 'Driver says OK']],
  pickup: [[Truck, 'Driver leaves'], [Phone, '15 min before: call broker'], [MapPin, 'Check in']],
  bol: [[PackageOpen, 'Count freight'], [FileCheck2, 'Photo of BOL'], [Stamp, 'Write the seal'], [Handshake, 'Tell the broker']],
  track: [[Phone, 'Ask the driver'], [MapPin, 'Type the place'], [Handshake, 'Tell the broker'], [SquareParking, 'Plan parking']],
  delivery: [[MapPin, 'Arrive'], [PackageCheck, 'Unload'], [Signature, 'POD signed'], [FileCheck2, 'Photo of POD']],
  invoice: [[Wallet, 'Who pays?'], [Receipt, 'Make the invoice']],
  send: [[FolderOpen, 'RC + BOL + POD'], [Send, 'Send it'], [BadgeCheck, 'Ask if accepted']],
  money: [[CalendarClock, 'Wait for the date'], [Banknote, 'Money arrives'], [Scale, 'Compare with invoice']],
  close: [[FolderCheck, 'All papers saved'], [Check, 'Close the load'], [Package, 'Next load']],
};

export const QUESTION_ICONS = { where: Navigation, when: CalendarClock, hours: Timer, ok: BadgeCheck, app: AppWindow, again: RefreshCw, undo: Undo2 };

export const STATE_LOOK: Record<MainStep['state'], { ring: string; tile: string; word: string; text: string }> = {
  done: { ring: 'stroke-emerald-500', tile: 'bg-emerald-600 text-white', word: 'Done', text: 'text-emerald-700 dark:text-emerald-400' },
  doing: { ring: 'stroke-blue-600', tile: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300', word: 'Started', text: 'text-blue-700 dark:text-blue-300' },
  late: { ring: 'stroke-red-600', tile: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300', word: 'Late', text: 'text-red-700 dark:text-red-400' },
  open: { ring: 'stroke-slate-300', tile: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300', word: 'Open', text: 'text-slate-500 dark:text-slate-400' },
};

/** The step's icon inside a ring that fills as its tasks are done. */
export function StepRing({ step, size = 64 }: { step: Pick<MainStep, 'id' | 'state' | 'done' | 'total'>; size?: number }) {
  const Icon = STEP_ICONS[step.id];
  const look = STATE_LOOK[step.state];
  const part = step.state === 'done' ? 1 : step.total ? step.done / step.total : 0;
  const around = 2 * Math.PI * 29;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90">
        <circle cx="32" cy="32" r="29" fill="none" strokeWidth="4" className="stroke-slate-200 dark:stroke-slate-700" />
        {part > 0 && <circle cx="32" cy="32" r="29" fill="none" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${around * part} ${around}`} className={`${look.ring} transition-[stroke-dasharray] duration-500`} />}
      </svg>
      <span className={`flex items-center justify-center rounded-full ${look.tile}`} style={{ width: size * 0.72, height: size * 0.72 }}>
        <Icon style={{ width: size * 0.36, height: size * 0.36 }} />
      </span>
    </span>
  );
}

export function HowStrip({ id }: { id: MainStepId }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-3" aria-label="How to do it">
      {STEP_HOW[id].map(([Icon, text], i) => (
        <li key={text} className="flex items-center gap-2">
          {i > 0 && <span className="h-0.5 w-4 rounded bg-slate-300 sm:w-8 dark:bg-slate-600" aria-hidden="true" />}
          <span className="flex items-center gap-2 text-sm font-medium">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"><Icon className="h-5 w-5" aria-hidden="true" /></span>
            {text}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function CopyButton({ text, label = 'Copy', className = '' }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'blocked'>('idle');
  const Icon = state === 'copied' ? Check : Copy;
  return (
    <button
      type="button"
      onClick={() =>
        void navigator.clipboard.writeText(text).then(
          () => {
            setState('copied');
            setTimeout(() => setState('idle'), 2000);
          },
          () => setState('blocked')
        )
      }
      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800 ${className}`}
    >
      <Icon className={`h-4 w-4 ${state === 'copied' ? 'text-emerald-600' : ''}`} aria-hidden="true" />
      {state === 'copied' ? 'Copied' : state === 'blocked' ? 'Copy by hand' : label}
    </button>
  );
}
