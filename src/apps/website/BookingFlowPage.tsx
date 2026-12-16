import { useEffect, useState } from 'react';
import { addDays, format } from 'date-fns';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, Info, Printer, ShieldCheck } from 'lucide-react';
import type { AvailabilityOption, Locale, RoomTypeItem } from '../../shared/types';
import { formatMoney, formatNumberLocale, UI_COPY } from '../../shared/i18n';
import { BookingWidget } from './BookingWidget';
import { ArchitecturalFrame } from '../../components/ArchitecturalFrame';
import { EDITORIAL_EASE, StaggerGrid, StaggerItem } from '../../components/MotionPrimitives';
import {
  Alert,
  Button,
  EmptyState,
  Field,
  Input,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from '../../components/ui';

interface BookingFlowPageProps {
  locale: Locale;
  roomsCatalog: RoomTypeItem[];
  initialSearch?: {
    checkInDate?: string;
    checkOutDate?: string;
    adults?: number;
    children?: number;
    roomsCount?: number;
    roomSlug?: string;
    ref?: string;
    email?: string;
  };
  mode: 'book' | 'reservations';
  onNavigate?: (subPath: string) => void;
}

export function BookingFlowPage({
  locale,
  roomsCatalog,
  initialSearch,
  mode,
  onNavigate,
}: BookingFlowPageProps) {
  const t = UI_COPY[locale];
  const { notify } = useToast();

  const [searchParams, setSearchParams] = useState({
    checkInDate: initialSearch?.checkInDate || format(addDays(new Date(), 1), 'yyyy-MM-dd'),
    checkOutDate: initialSearch?.checkOutDate || format(addDays(new Date(), 3), 'yyyy-MM-dd'),
    adults: initialSearch?.adults || 1,
    children: initialSearch?.children || 0,
    roomsCount: initialSearch?.roomsCount || 1,
  });

  const [promoCode, setPromoCode] = useState('');
  const [appliedPromo, setAppliedPromo] = useState('');
  const [nights, setNights] = useState(2);
  const [options, setOptions] = useState<AvailabilityOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [availError, setAvailError] = useState<string | null>(null);
  const [selectedRoomTypeId, setSelectedRoomTypeId] = useState<number | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [nationality, setNationality] = useState('');
  const [arrivalWindow, setArrivalWindow] = useState('flexible');
  const [specialRequests, setSpecialRequests] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    bookingReference: string;
    status: string;
    paymentStatus: string;
    totalAmount: string | null;
    currency: string;
    checkInDate: string;
    checkOutDate: string;
    nights: number;
    cancellationToken?: string | null;
    cancellationTokenExpiresAt?: string | null;
  } | null>(null);

  const [lookupRef, setLookupRef] = useState(initialSearch?.ref || '');
  const [lookupEmail, setLookupEmail] = useState(initialSearch?.email || '');
  const [lookupToken, setLookupToken] = useState('');
  const [lookupResult, setLookupResult] = useState<{
    booking: {
      bookingReference: string;
      status: string;
      paymentStatus: string;
      checkInDate: string;
      checkOutDate: string;
      nights: number;
      adults: number;
      children: number;
      roomsCount: number;
      totalAmount: string | null;
      currency: string;
    };
    rooms: Array<{ id: number; roomTypeNameEn: string; roomTypeNameAr: string }>;
  } | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  const loadAvailability = async (params: typeof searchParams, promo: string) => {
    setLoading(true);
    setAvailError(null);
    try {
      const q = new URLSearchParams({
        checkInDate: params.checkInDate,
        checkOutDate: params.checkOutDate,
        adults: String(params.adults),
        children: String(params.children),
        roomsCount: String(params.roomsCount),
      });
      if (promo.trim()) q.set('promotionCode', promo.trim());

      const res = await fetch(`/api/v1/availability?${q.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setAvailError(data.error || 'Unable to verify availability');
        setOptions([]);
        return;
      }
      setNights(data.nights);
      setOptions(data.options || []);
      if (initialSearch?.roomSlug) {
        const match = (data.options as AvailabilityOption[]).find(
          (o) => o.slug === initialSearch.roomSlug && o.canAccommodateRequest,
        );
        if (match) setSelectedRoomTypeId(match.roomTypeId);
      }
    } catch {
      setAvailError('Network error while checking live availability.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (mode === 'book') {
      void loadAvailability(searchParams, appliedPromo);
    }
  }, [mode]);

  const selectedOption = options.find((o) => o.roomTypeId === selectedRoomTypeId) || null;

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOption) return;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const idempotencyKey = `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const arrivalNote =
        arrivalWindow !== 'flexible' ? `Estimated Arrival: ${arrivalWindow}` : '';
      const combinedRequests = [arrivalNote, specialRequests.trim()].filter(Boolean).join(' · ');

      const res = await fetch('/api/v1/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey,
          ...searchParams,
          roomTypeId: selectedOption.roomTypeId,
          promotionCode: appliedPromo || undefined,
          locale,
          guest: {
            fullName,
            email,
            phone,
            nationality: nationality || undefined,
          },
          specialRequests: combinedRequests || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || 'Reservation request could not be completed.');
        return;
      }
      setConfirmation({
        ...data.booking,
        cancellationToken: data.cancellationToken ?? null,
        cancellationTokenExpiresAt: data.cancellationTokenExpiresAt ?? null,
      });
      notify({
        tone: 'success',
        title: locale === 'ar' ? 'تم استلام طلب الحجز' : 'Reservation Recorded',
        description: data.booking.bookingReference,
      });
      void loadAvailability(searchParams, appliedPromo);
    } catch {
      setSubmitError('Network error while submitting reservation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupLoading(true);
    setLookupError(null);
    try {
      const q = new URLSearchParams({ ref: lookupRef.trim(), email: lookupEmail.trim() });
      const res = await fetch(`/api/v1/bookings/lookup?${q.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setLookupError(data.error || 'Reservation not found.');
        setLookupResult(null);
        return;
      }
      setLookupResult(data);
    } catch {
      setLookupError('Unable to reach reservation service.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleCancelReservation = async () => {
    if (!lookupResult) return;
    setLookupLoading(true);
    try {
      const res = await fetch('/api/v1/bookings/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingReference: lookupResult.booking.bookingReference,
          cancellationToken: lookupToken.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLookupError(data.error || 'Unable to cancel reservation.');
        return;
      }
      setLookupResult({ ...lookupResult, booking: data.booking });
      notify({
        tone: 'info',
        title: locale === 'ar' ? 'تم إلغاء الحجز' : 'Reservation Cancelled',
        description: lookupResult.booking.bookingReference,
      });
    } finally {
      setLookupLoading(false);
    }
  };

  if (mode === 'reservations') {
    return (
      <section className="mx-auto max-w-3xl px-6 py-16">
        <div className="space-y-3">
          <h1 className="font-display text-3xl font-semibold text-stone-900 dark:text-stone-100 md:text-4xl">
            {t.lookupTitle}
          </h1>
          <p className="text-sm text-stone-600 dark:text-stone-400">{t.lookupSubtitle}</p>
        </div>

        <form
          onSubmit={handleLookup}
          className="mt-8 grid grid-cols-1 gap-4 rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917] sm:grid-cols-4 sm:items-end"
        >
          <Field label={t.bookingReference}>
            <Input
              type="text"
              required
              placeholder="NMC-261215-XXXXXX"
              value={lookupRef}
              onChange={(e) => setLookupRef(e.target.value)}
              className="font-mono-tabular uppercase"
            />
          </Field>
          <Field label={t.email}>
            <Input
              type="email"
              required
              value={lookupEmail}
              onChange={(e) => setLookupEmail(e.target.value)}
            />
          </Field>
          <Field label={locale === 'ar' ? 'رمز الإلغاء' : 'Cancellation token'}>
            <Input
              type="text"
              value={lookupToken}
              onChange={(e) => setLookupToken(e.target.value)}
              placeholder={locale === 'ar' ? 'من صفحة تأكيد الحجز' : 'From your booking confirmation'}
              className="font-mono-tabular"
            />
          </Field>
          <Button type="submit" loading={lookupLoading} className="h-11 w-full">
            {t.findReservation}
          </Button>
        </form>

        {lookupError && (
          <Alert tone="error" className="mt-4">
            {lookupError}
          </Alert>
        )}

        {lookupResult && (
          <div className="mt-8 rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4 dark:border-stone-800">
              <div>
                <p className="text-xs text-stone-500">{t.bookingReference}</p>
                <p className="font-mono-tabular text-xl font-semibold text-stone-900 dark:text-stone-100">
                  {lookupResult.booking.bookingReference}
                </p>
              </div>
              <div className="text-sm font-medium text-[#8F6235] dark:text-[#C89B68]">
                {lookupResult.booking.status.replace(/_/g, ' ')}
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-stone-500">{t.checkIn}</dt>
                <dd className="font-mono-tabular">{lookupResult.booking.checkInDate}</dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500">{t.checkOut}</dt>
                <dd className="font-mono-tabular">{lookupResult.booking.checkOutDate}</dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500">{t.total}</dt>
                <dd className="font-mono-tabular">
                  {lookupResult.booking.totalAmount
                    ? formatMoney(lookupResult.booking.totalAmount, lookupResult.booking.currency, locale)
                    : t.ratePendingOwner}
                </dd>
              </div>
            </dl>
            {lookupResult.rooms.length > 0 && (
              <div className="mt-4 border-t border-stone-100 pt-4 text-sm text-stone-600 dark:border-stone-800 dark:text-stone-400">
                <span className="me-2 font-medium text-stone-800 dark:text-stone-200">
                  {t.rooms}:
                </span>
                {lookupResult.rooms.map((r) => (
                  <span key={r.id} className="me-3">
                    {locale === 'ar' ? r.roomTypeNameAr : r.roomTypeNameEn}
                  </span>
                ))}
                <span className="font-mono-tabular ms-2 text-xs text-stone-500">
                  ({lookupResult.booking.nights} {t.nightsLabel} · {lookupResult.booking.adults} {t.adults}
                  {lookupResult.booking.children > 0 ? ` · ${lookupResult.booking.children} ${t.children}` : ''})
                </span>
              </div>
            )}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4 dark:border-stone-800">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => window.print()}>
                  <Printer className="h-3.5 w-3.5" />
                  <span>{locale === 'ar' ? 'طباعة الملخص' : 'Print Summary'}</span>
                </Button>
                {onNavigate && (
                  <Button variant="ghost" size="sm" onClick={() => onNavigate('/help')}>
                    {t.helpCenterHeading}
                  </Button>
                )}
              </div>
              {lookupResult.booking.status !== 'cancelled' &&
                lookupResult.booking.status !== 'checked_out' && (
                  <Button
                    variant="danger"
                    size="sm"
                    loading={lookupLoading}
                    disabled={lookupToken.trim().length < 10}
                    onClick={() => void handleCancelReservation()}
                  >
                    {t.cancelReservation}
                  </Button>
                )}
            </div>
          </div>
        )}
      </section>
    );
  }

  const activeStep = confirmation ? 3 : selectedOption ? 3 : 2;
  const promoHasDiscount = Boolean(appliedPromo && options.some((o) => o.discountAmount > 0));

  return (
    <section className="mx-auto max-w-6xl px-6 py-12">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-6">
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-semibold text-stone-900 dark:text-stone-100 md:text-4xl">
            {t.bookingTitle}
          </h1>
          <p className="text-sm text-stone-600 dark:text-stone-400">{t.bookingSubtitle}</p>
        </div>

        {/* 3-Step Visual Booking Progression */}
        <ol className="flex flex-wrap items-center gap-3 text-xs font-medium">
          {[
            { num: 1, label: t.stepDates },
            { num: 2, label: t.stepRoom },
            { num: 3, label: t.stepGuest },
          ].map((s) => {
            const done = activeStep > s.num || Boolean(confirmation);
            const current = activeStep === s.num && !confirmation;
            return (
              <li
                key={s.num}
                className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 ${
                  done
                    ? 'border-emerald-300 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : current
                      ? 'border-[#8F6235] bg-[#8F6235]/10 text-[#8F6235] dark:border-[#C89B68] dark:bg-[#C89B68]/15 dark:text-[#C89B68]'
                      : 'border-stone-200 text-stone-500 dark:border-stone-800 dark:text-stone-400'
                }`}
              >
                {done && <Check className="h-3.5 w-3.5" />}
                <span>{s.label}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <BookingWidget
        locale={locale}
        initialCheckIn={searchParams.checkInDate}
        initialCheckOut={searchParams.checkOutDate}
        initialAdults={searchParams.adults}
        initialChildren={searchParams.children}
        initialRooms={searchParams.roomsCount}
        onSearch={(next) => {
          setSearchParams(next);
          setSelectedRoomTypeId(null);
          setConfirmation(null);
          void loadAvailability(next, appliedPromo);
        }}
      />

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Input
          type="text"
          value={promoCode}
          onChange={(e) => setPromoCode(e.target.value)}
          placeholder={t.promoCode}
          className="h-10 w-56 bg-white dark:bg-[#1C1917]"
        />
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setAppliedPromo(promoCode.trim());
            void loadAvailability(searchParams, promoCode.trim());
          }}
        >
          {t.apply}
        </Button>
        <span className="font-mono-tabular text-xs text-stone-500">
          {formatNumberLocale(nights, locale)} {t.nightsLabel}
        </span>
        {appliedPromo && (
          <span
            className={`text-xs font-medium ${
              promoHasDiscount ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'
            }`}
          >
            {promoHasDiscount
              ? locale === 'ar'
                ? `تم تطبيق الكود (${appliedPromo})`
                : `Promotion applied (${appliedPromo})`
              : locale === 'ar'
                ? 'الكود غير مفعل أو لا يطابق أسعار مفعلة حالياً'
                : 'Code checked — no eligible active discount on current rates'}
          </span>
        )}
      </div>

      <AnimatePresence>
        {confirmation && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: EDITORIAL_EASE }}
          >
            <Alert
              tone="success"
              title={locale === 'ar' ? 'تم استلام طلب الحجز بنجاح' : 'Reservation Recorded'}
              className="mt-8"
            >
          <p>
            {locale === 'ar'
              ? 'احتفظ بالرقم المرجعي التالي لمتابعة حجزك أو التواصل مع مكتب الاستقبال.'
              : 'Keep your booking reference below to review or manage your stay.'}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <span className="font-mono-tabular text-base font-bold">{confirmation.bookingReference}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void navigator.clipboard?.writeText(confirmation.bookingReference);
                notify({
                  tone: 'success',
                  title: locale === 'ar' ? 'تم نسخ المرجع' : 'Reference Copied',
                });
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              <span>{locale === 'ar' ? 'نسخ الرقم المرجعي' : 'Copy Reference'}</span>
            </Button>
          </div>
          {confirmation.cancellationToken && (
            <div className="mt-3 rounded-lg border border-stone-200 bg-[#FAF8F5] p-3 dark:border-stone-800 dark:bg-[#12100E]">
              <p className="text-xs font-medium text-stone-600 dark:text-stone-400">
                {locale === 'ar'
                  ? 'رمز الإلغاء — احتفظ به لإلغاء الحجز أونلاين. لن يظهر مرة أخرى.'
                  : 'Cancellation token - keep it to cancel online. It is shown only once.'}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <code className="min-w-0 break-all font-mono-tabular text-xs text-stone-900 dark:text-stone-100">
                  {confirmation.cancellationToken}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(confirmation.cancellationToken as string);
                    notify({
                      tone: 'success',
                      title: locale === 'ar' ? 'تم نسخ الرمز' : 'Token Copied',
                    });
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{locale === 'ar' ? 'نسخ' : 'Copy'}</span>
                </Button>
              </div>
            </div>
          )}
          <p className="font-mono-tabular pt-1">
            {confirmation.checkInDate} → {confirmation.checkOutDate} ·{' '}
            {confirmation.totalAmount
              ? formatMoney(confirmation.totalAmount, confirmation.currency, locale)
              : t.ratePendingOwner}
          </p>
        </Alert>
          </motion.div>
        )}
      </AnimatePresence>

      {availError && (
        <Alert tone="error" className="mt-6">
          {availError}
        </Alert>
      )}

      {loading ? (
        <div className="mt-8 space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-44 w-full rounded-xl" />
          ))}
        </div>
      ) : options.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title={locale === 'ar' ? 'لا توجد غرف متاحة' : 'No Matching Rooms'}
            description={
              locale === 'ar'
                ? 'جرّب تعديل تواريخ الوصول أو عدد الضيوف لعرض فئات أخرى.'
                : 'Try adjusting your check-in dates or guest count to view available categories.'
            }
          />
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <StaggerGrid className="space-y-4 lg:col-span-7">
            {options.map((opt) => {
              const catalogItem = roomsCatalog.find((r) => r.id === opt.roomTypeId);
              const primaryImg = catalogItem?.images?.[0] || null;
              const isSelected = selectedRoomTypeId === opt.roomTypeId;

              return (
                <StaggerItem
                  key={opt.roomTypeId}
                  hoverLift
                  className={`grid grid-cols-1 overflow-hidden rounded-xl border bg-white transition-colors dark:bg-[#1C1917] sm:grid-cols-12 ${
                    isSelected
                      ? 'border-[#8F6235] dark:border-[#C89B68]'
                      : 'border-stone-200 dark:border-stone-800'
                  }`}
                >
                  <div className="overflow-hidden sm:col-span-5">
                    {/* aspect-auto at sm: with h-full, an explicit 4/3 ratio plus a fixed
                        row height used to compute a width wider than the column, so the
                        frame spilled over the text beside it. */}
                    <ArchitecturalFrame
                      image={primaryImg}
                      title={locale === 'ar' ? opt.nameAr : opt.nameEn}
                      locale={locale}
                      aspectClass="aspect-[4/3] sm:aspect-auto sm:h-full sm:w-full"
                    />
                  </div>
                  <div className="flex flex-col justify-between p-5 sm:col-span-7">
                    <div>
                      <h3 className="break-words font-display text-xl font-semibold text-stone-900 dark:text-stone-100">
                        {locale === 'ar' ? opt.nameAr : opt.nameEn}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
                        <span className="whitespace-nowrap font-mono-tabular">
                          {opt.areaSqm} {t.sqm}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="whitespace-nowrap">
                          {t.maxGuests}: {opt.maxGuests}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="min-w-0 break-words">{locale === 'ar' ? opt.bedConfigAr : opt.bedConfigEn}</span>
                      </div>
                      <p className="mt-3 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                        {locale === 'ar' ? opt.shortDescAr : opt.shortDescEn}
                      </p>
                    </div>

                    <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-stone-100 pt-4 dark:border-stone-800">
                      <div>
                        {opt.pricingConfigured && opt.totalAmount !== null ? (
                          <div>
                            <p className="font-mono-tabular text-lg font-semibold text-stone-900 dark:text-stone-100">
                              {formatMoney(opt.totalAmount, opt.currency, locale)}
                            </p>
                            <p className="whitespace-nowrap font-mono-tabular text-xs text-stone-500">
                              {formatMoney(opt.averageNightlyRate, opt.currency, locale)} {t.perNight}
                            </p>
                          </div>
                        ) : (
                          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                            <Info className="h-3.5 w-3.5 shrink-0" />
                            <span>{t.ratePendingOwner}</span>
                          </p>
                        )}
                        <p className="mt-1 text-xs text-stone-500">
                          {opt.canAccommodateRequest
                            ? `${opt.availableRooms} ${t.availableUnits}`
                            : opt.restrictionReason || t.soldOut}
                        </p>
                      </div>

                      <Button
                        variant={isSelected ? 'secondary' : 'primary'}
                        size="sm"
                        disabled={!opt.canAccommodateRequest}
                        onClick={() => setSelectedRoomTypeId(opt.roomTypeId)}
                      >
                        {isSelected
                          ? locale === 'ar'
                            ? 'تم الاختيار'
                            : 'Selected'
                          : t.bookNow}
                      </Button>
                    </div>
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerGrid>

          <div className="lg:col-span-5">
            <div className="sticky top-24 rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]">
              <h2 className="font-display text-xl font-semibold text-stone-900 dark:text-stone-100">
                {t.guestDetails}
              </h2>

              {!selectedOption ? (
                <p className="mt-4 text-sm text-stone-600 dark:text-stone-400">
                  {locale === 'ar'
                    ? 'اختر غرفة متاحة من القائمة للمتابعة وإدخال بيانات الحجز.'
                    : 'Select an available room from the list to review pricing and complete your reservation.'}
                </p>
              ) : (
                <form onSubmit={handleConfirmBooking} className="mt-5 space-y-4">
                  <div className="rounded-lg bg-[#FAF8F5] p-4 text-sm dark:bg-[#12100E]">
                    <p className="font-semibold text-stone-900 dark:text-stone-100">
                      {locale === 'ar' ? selectedOption.nameAr : selectedOption.nameEn}
                    </p>
                    <p className="font-mono-tabular mt-1 text-xs text-stone-500">
                      {searchParams.checkInDate} → {searchParams.checkOutDate} ({nights} {t.nightsLabel} ·{' '}
                      {searchParams.roomsCount} {t.rooms})
                    </p>
                    {selectedOption.pricingConfigured ? (
                      <dl className="mt-3 space-y-1.5 border-t border-stone-200 pt-3 text-xs dark:border-stone-800">
                        <div className="flex items-baseline justify-between gap-3">
                          <dt className="min-w-0 break-words">{t.subtotal}</dt>
                          <dd className="shrink-0 whitespace-nowrap font-mono-tabular">
                            {formatMoney(selectedOption.subtotalAllRooms, selectedOption.currency, locale)}
                          </dd>
                        </div>
                        {selectedOption.discountAmount > 0 && (
                          <div className="flex items-baseline justify-between gap-3 text-emerald-700 dark:text-emerald-400">
                            <dt className="min-w-0 break-words">{t.discount}</dt>
                            <dd className="shrink-0 whitespace-nowrap font-mono-tabular">
                              -{formatMoney(selectedOption.discountAmount, selectedOption.currency, locale)}
                            </dd>
                          </div>
                        )}
                        <div className="flex items-baseline justify-between gap-3">
                          <dt className="min-w-0 break-words">{t.taxes}</dt>
                          <dd className="shrink-0 whitespace-nowrap font-mono-tabular">
                            {formatMoney(selectedOption.taxAmount, selectedOption.currency, locale)}
                          </dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-3 border-t border-stone-200 pt-2 text-sm font-semibold dark:border-stone-800">
                          <dt className="min-w-0 break-words">{t.total}</dt>
                          <dd className="shrink-0 whitespace-nowrap font-mono-tabular">
                            {formatMoney(selectedOption.totalAmount, selectedOption.currency, locale)}
                          </dd>
                        </div>
                      </dl>
                    ) : (
                      <Alert tone="warning" className="mt-3">
                        {locale === 'ar'
                          ? 'الأسعار الرسمية قيد التجهيز من الإدارة. سيتم تسجيل طلب الحجز مع تأكيد التوافر الفعلي.'
                          : 'Official nightly rates are pending owner configuration. Your request reserves inventory and awaits front-desk rate confirmation.'}
                      </Alert>
                    )}
                  </div>

                  <Field label={t.fullName}>
                    <Input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </Field>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label={t.email}>
                      <Input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </Field>
                    <Field label={t.phone}>
                      <Input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label={t.nationality}>
                      <Input
                        type="text"
                        value={nationality}
                        onChange={(e) => setNationality(e.target.value)}
                      />
                    </Field>
                    <Field label={t.arrivalTimeLabel}>
                      <Select
                        value={arrivalWindow}
                        onChange={setArrivalWindow}
                        options={[
                          {
                            value: 'flexible',
                            label: locale === 'ar' ? 'مرن / استقبال ٢٤ ساعة' : 'Flexible (24h Desk)',
                          },
                          { value: '15:00 - 18:00', label: '15:00 – 18:00' },
                          { value: '18:00 - 21:00', label: '18:00 – 21:00' },
                          { value: '21:00 - 00:00', label: '21:00 – 00:00' },
                          {
                            value: 'After 00:00 (Late Arrival)',
                            label: locale === 'ar' ? 'بعد منتصف الليل' : 'After 00:00 (Late)',
                          },
                        ]}
                      />
                    </Field>
                  </div>

                  <Field label={t.specialRequests}>
                    <Textarea
                      rows={3}
                      placeholder={
                        locale === 'ar'
                          ? 'مثال: توصيل من المطار، طابق هادئ...'
                          : 'e.g. Airport pickup flight number, extra pillows...'
                      }
                      value={specialRequests}
                      onChange={(e) => setSpecialRequests(e.target.value)}
                    />
                  </Field>

                  {submitError && <Alert tone="error">{submitError}</Alert>}

                  <Button type="submit" loading={submitting} className="h-11 w-full">
                    <ShieldCheck className="h-4 w-4" />
                    <span>{t.confirmReservation}</span>
                  </Button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
