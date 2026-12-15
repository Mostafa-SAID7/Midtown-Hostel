import { useEffect, useRef, useState } from 'react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isBefore,
  isSameDay,
  isSameMonth,
  isWithinInterval,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { ar as arLocale, enUS } from 'date-fns/locale';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Locale } from '../../shared/types';

export interface CalendarProps {
  selectedDate?: string; // YYYY-MM-DD
  minDate?: string;
  rangeStart?: string;
  rangeEnd?: string;
  locale: Locale;
  onSelect: (dateStr: string) => void;
}

export function Calendar({
  selectedDate,
  minDate,
  rangeStart,
  rangeEnd,
  locale,
  onSelect,
}: CalendarProps) {
  const initialMonth = selectedDate ? parseISO(selectedDate) : new Date();
  const [viewMonth, setViewMonth] = useState<Date>(startOfMonth(initialMonth));

  const dfLocale = locale === 'ar' ? arLocale : enUS;
  const monthStart = startOfMonth(viewMonth);
  const monthEnd = endOfMonth(viewMonth);
  const gridStart = startOfWeek(monthStart, { weekStartsOn: locale === 'ar' ? 6 : 0 });
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn: locale === 'ar' ? 6 : 0 });

  const days = eachDayOfInterval({ start: gridStart, end: gridEnd });
  const weekHeaders = days.slice(0, 7).map((d) => format(d, 'EEEEEE', { locale: dfLocale }));

  const minParsed = minDate ? parseISO(minDate) : null;
  const selParsed = selectedDate ? parseISO(selectedDate) : null;
  const rStart = rangeStart ? parseISO(rangeStart) : null;
  const rEnd = rangeEnd ? parseISO(rangeEnd) : null;

  return (
    <div className="w-72 rounded-xl border border-stone-200 bg-white p-3.5 shadow-lg dark:border-stone-700 dark:bg-[#1C1917]">
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => setViewMonth((m) => subMonths(m, 1))}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
        >
          {locale === 'ar' ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
        <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
          {format(viewMonth, 'MMMM yyyy', { locale: dfLocale })}
        </span>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => setViewMonth((m) => addMonths(m, 1))}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
        >
          {locale === 'ar' ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-stone-500">
        {weekHeaders.map((w, i) => (
          <div key={i} className="py-1">
            {w}
          </div>
        ))}
      </div>

      <div className="mt-1 grid grid-cols-7 gap-1">
        {days.map((day) => {
          const dayStr = format(day, 'yyyy-MM-dd');
          const inMonth = isSameMonth(day, viewMonth);
          const isDisabled = minParsed ? isBefore(day, minParsed) : false;
          const isSelected = selParsed ? isSameDay(day, selParsed) : false;
          const inRange =
            rStart && rEnd && !isBefore(rEnd, rStart)
              ? isWithinInterval(day, { start: rStart, end: rEnd })
              : false;

          return (
            <button
              key={dayStr}
              type="button"
              disabled={isDisabled}
              onClick={() => onSelect(dayStr)}
              className={`font-mono-tabular flex h-8 w-full items-center justify-center rounded-lg text-xs transition-colors ${
                isSelected
                  ? 'bg-[#8F6235] font-semibold text-white dark:bg-[#C89B68] dark:text-[#12100E]'
                  : inRange
                    ? 'bg-[#8F6235]/15 text-[#8F6235] dark:bg-[#C89B68]/20 dark:text-[#C89B68]'
                    : inMonth
                      ? 'text-stone-800 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800'
                      : 'text-stone-400 dark:text-stone-600'
              } ${isDisabled ? 'cursor-not-allowed opacity-35 hover:bg-transparent' : ''}`}
            >
              {format(day, 'd')}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface DatePickerProps {
  value: string;
  onChange: (dateStr: string) => void;
  minDate?: string;
  rangeStart?: string;
  rangeEnd?: string;
  locale: Locale;
  placeholder?: string;
  size?: 'sm' | 'md';
}

export function DatePicker({
  value,
  onChange,
  minDate,
  rangeStart,
  rangeEnd,
  locale,
  placeholder = 'YYYY-MM-DD',
  size = 'md',
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const dfLocale = locale === 'ar' ? arLocale : enUS;
  const displayLabel = value
    ? format(parseISO(value), 'dd MMM yyyy', { locale: dfLocale })
    : placeholder;

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`flex w-full items-center justify-between gap-2 rounded-lg border border-stone-200 bg-[#FAF8F5] text-start text-stone-900 outline-none transition-colors hover:border-stone-300 focus-visible:border-[#8F6235] dark:border-stone-700 dark:bg-[#12100E] dark:text-stone-100 dark:focus-visible:border-[#C89B68] ${
          size === 'sm' ? 'h-9 px-2.5 text-xs' : 'h-11 px-3 text-sm'
        }`}
      >
        <span className="font-mono-tabular truncate">{displayLabel}</span>
        <CalendarIcon className="h-4 w-4 shrink-0 text-[#8F6235] dark:text-[#C89B68]" />
      </button>

      {open && (
        <div className="absolute start-0 z-50 mt-1.5">
          <Calendar
            selectedDate={value}
            minDate={minDate}
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            locale={locale}
            onSelect={(dateStr) => {
              onChange(dateStr);
              setOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
}
