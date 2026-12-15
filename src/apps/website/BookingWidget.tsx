import { useState } from 'react';
import { addDays, format } from 'date-fns';
import { Search, Users } from 'lucide-react';
import type { Locale } from '../../shared/types';
import { UI_COPY } from '../../shared/i18n';
import { Alert, Button, DatePicker, Field, Select } from '../../components/ui';

interface BookingWidgetProps {
  locale: Locale;
  initialCheckIn?: string;
  initialCheckOut?: string;
  initialAdults?: number;
  initialChildren?: number;
  initialRooms?: number;
  onSearch: (params: {
    checkInDate: string;
    checkOutDate: string;
    adults: number;
    children: number;
    roomsCount: number;
  }) => void;
}

export function BookingWidget({
  locale,
  initialCheckIn,
  initialCheckOut,
  initialAdults = 1,
  initialChildren = 0,
  initialRooms = 1,
  onSearch,
}: BookingWidgetProps) {
  const t = UI_COPY[locale];
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const defaultCheckIn = initialCheckIn || format(addDays(new Date(), 1), 'yyyy-MM-dd');
  const defaultCheckOut = initialCheckOut || format(addDays(new Date(), 3), 'yyyy-MM-dd');

  const [checkInDate, setCheckInDate] = useState(defaultCheckIn);
  const [checkOutDate, setCheckOutDate] = useState(defaultCheckOut);
  const [adults, setAdults] = useState(initialAdults);
  const [children, setChildren] = useState(initialChildren);
  const [roomsCount, setRoomsCount] = useState(initialRooms);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkInDate || !checkOutDate || checkOutDate <= checkInDate) {
      setError(
        locale === 'ar'
          ? 'يجب أن يكون تاريخ المغادرة بعد تاريخ الوصول.'
          : 'Check-out date must be after check-in date.',
      );
      return;
    }
    setError(null);
    onSearch({ checkInDate, checkOutDate, adults, children, roomsCount });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full rounded-xl border border-stone-200 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1C1917] md:p-5"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
        <Field label={t.checkIn}>
          <DatePicker
            value={checkInDate}
            minDate={todayStr}
            rangeStart={checkInDate}
            rangeEnd={checkOutDate}
            locale={locale}
            onChange={(next) => {
              setCheckInDate(next);
              if (checkOutDate <= next) {
                setCheckOutDate(format(addDays(new Date(`${next}T00:00:00`), 1), 'yyyy-MM-dd'));
              }
            }}
          />
        </Field>

        <Field label={t.checkOut}>
          <DatePicker
            value={checkOutDate}
            minDate={checkInDate || todayStr}
            rangeStart={checkInDate}
            rangeEnd={checkOutDate}
            locale={locale}
            onChange={setCheckOutDate}
          />
        </Field>

        <Field
          label={
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-[#8F6235] dark:text-[#C89B68]" />
              {t.adults}
            </span>
          }
        >
          <Select
            ariaLabel={t.adults}
            value={String(adults)}
            onChange={(v) => setAdults(Number(v))}
            options={[1, 2, 3, 4, 5, 6, 8, 10].map((n) => ({
              value: String(n),
              label: String(n),
            }))}
          />
        </Field>

        <Field label={t.children}>
          <Select
            ariaLabel={t.children}
            value={String(children)}
            onChange={(v) => setChildren(Number(v))}
            options={[0, 1, 2, 3, 4, 6].map((n) => ({
              value: String(n),
              label: String(n),
            }))}
          />
        </Field>

        <Field label={t.rooms}>
          <Select
            ariaLabel={t.rooms}
            value={String(roomsCount)}
            onChange={(v) => setRoomsCount(Number(v))}
            options={[1, 2, 3, 4].map((n) => ({
              value: String(n),
              label: String(n),
            }))}
          />
        </Field>

        <Button type="submit" size="md" className="h-11 w-full">
          <Search className="h-4 w-4 shrink-0" />
          <span>{t.searchAvailability}</span>
        </Button>
      </div>

      {error && (
        <Alert tone="error" className="mt-3">
          {error}
        </Alert>
      )}
    </form>
  );
}
