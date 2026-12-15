import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react';

export type AlertTone = 'info' | 'success' | 'warning' | 'error';

export interface AlertProps {
  tone?: AlertTone;
  title?: string;
  children: ReactNode;
  className?: string;
}

const TONE_MAP: Record<AlertTone, { box: string; icon: typeof Info; label: string }> = {
  info: {
    box: 'border-stone-300 bg-[#F2EFE9]/80 text-stone-800 dark:border-stone-700 dark:bg-[#1C1917] dark:text-stone-200',
    icon: Info,
    label: 'Notice',
  },
  success: {
    box: 'border-emerald-300 bg-emerald-50/80 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200',
    icon: CheckCircle2,
    label: 'Confirmed',
  },
  warning: {
    box: 'border-amber-300 bg-amber-50/80 text-amber-900 dark:border-amber-900 dark:bg-amber-950/35 dark:text-amber-200',
    icon: TriangleAlert,
    label: 'Attention',
  },
  error: {
    box: 'border-red-300 bg-red-50/80 text-red-900 dark:border-red-900 dark:bg-red-950/35 dark:text-red-200',
    icon: AlertCircle,
    label: 'Error',
  },
};

export function Alert({ tone = 'info', title, children, className = '' }: AlertProps) {
  const cfg = TONE_MAP[tone];
  const Icon = cfg.icon;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded-xl border p-4 text-xs leading-relaxed ${cfg.box} ${className}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}
