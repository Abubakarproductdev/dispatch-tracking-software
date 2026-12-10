import { Ban, CircleAlert, CircleCheck } from 'lucide-react';
import type { CarrierStatus } from '@/lib/carrierReadiness';

const STYLES: Record<CarrierStatus, { className: string; Icon: typeof Ban }> = {
  Ready: {
    className: 'bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900',
    Icon: CircleCheck,
  },
  'Not ready': {
    className: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-900',
    Icon: CircleAlert,
  },
  Blocked: {
    className: 'bg-red-50 text-red-800 ring-red-200 dark:bg-red-950/50 dark:text-red-300 dark:ring-red-900',
    Icon: Ban,
  },
};

/** Status pill with icon + text (never colour alone). */
export function ReadinessBadge({ status }: { status: CarrierStatus }) {
  const { className, Icon } = STYLES[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${className}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {status}
    </span>
  );
}
