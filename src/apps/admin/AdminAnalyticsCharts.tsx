import { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Calendar, FileDown, MessageSquare, Star, TrendingUp } from 'lucide-react';
import type { Locale, ThemeMode } from '../../shared/types';
import { Button, useToast } from '../../components/ui';
import { EditorialReveal } from '../../components/MotionPrimitives';
import { exportMonthlyRevenuePdf } from './monthlyRevenuePdf';

export interface DailySeriesPoint {
  date: string;
  label: string;
  bookings: number;
  checkIns: number;
  checkOuts: number;
  occupiedUnits: number;
  occupancyRate: number;
  revenue: number;
}

export interface StatusBreakdownItem {
  status: string;
  count: number;
  revenue: number;
}

export interface RoomTypeBreakdownItem {
  roomTypeId: number;
  slug: string;
  nameEn: string;
  nameAr: string;
  unitsCount: number;
  bookingsCount: number;
  nightsSold: number;
  revenue: number;
  baseRate: number | null;
}

export interface OverviewAnalyticsData {
  range: '14d' | 'upcoming14d' | '30d' | string;
  dailySeries: DailySeriesPoint[];
  statusBreakdown: StatusBreakdownItem[];
  sourceBreakdown: Array<{ source: string; count: number; revenue: number }>;
  roomTypeBreakdown: RoomTypeBreakdownItem[];
  pulse: {
    avgLengthOfStay: number;
    pendingReviewsCount: number;
    totalGuestsCount: number;
    totalRefunded: number;
    upcoming7dArrivals: number;
    projected7dRevenue: number;
  };
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number | string;
    color?: string;
    dataKey?: string;
    payload?: Record<string, any>;
  }>;
  label?: string | number;
  currency: string;
  locale: Locale;
}

function ChartTooltipCard({ active, payload, label, currency, locale }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;

  return (
    <div className="min-w-[12.5rem] rounded-lg border border-stone-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur-sm dark:border-stone-700 dark:bg-[#1C1917]/95">
      <p className="font-mono-tabular mb-2 border-b border-stone-100 pb-1.5 font-semibold text-stone-900 dark:border-stone-800 dark:text-stone-100">
        {row?.date || label}
      </p>
      <div className="space-y-1.5">
        {payload.map((entry, idx) => {
          const val = Number(entry.value ?? 0);
          const key = String(entry.dataKey || '');
          let formatted = String(val);
          if (key === 'revenue' || key === 'revenueNum' || key === 'projectedRevenue') {
            formatted = `${val.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${currency}`;
          } else if (key === 'occupancyRate') {
            formatted = `${val}%`;
          } else if (key === 'count' && typeof row?.share === 'number') {
            formatted = `${val} (${row.share}%)`;
          }
          return (
            <div key={idx} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-stone-600 dark:text-stone-400">
                <span
                  className="inline-block h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: entry.color || '#8F6235' }}
                />
                <span>{entry.name}</span>
              </span>
              <span className="font-mono-tabular font-semibold text-stone-900 dark:text-stone-100">
                {formatted}
              </span>
            </div>
          );
        })}
        {row && typeof row.occupiedUnits === 'number' && (
          <div className="mt-1.5 flex items-center justify-between gap-4 border-t border-stone-100 pt-1.5 text-[11px] text-stone-500 dark:border-stone-800">
            <span>{locale === 'ar' ? 'الوحدات المشغولة' : 'Occupied Units'}</span>
            <span className="font-mono-tabular">{row.occupiedUnits}</span>
          </div>
        )}
      </div>
    </div>
  );
}

const STATUS_META: Record<
  string,
  { labelEn: string; labelAr: string; color: string }
> = {
  confirmed: { labelEn: 'Confirmed', labelAr: 'مؤكد', color: '#16A34A' },
  checked_in: { labelEn: 'Checked In', labelAr: 'تم الوصول', color: '#8F6235' },
  pending_confirmation: { labelEn: 'Pending Confirmation', labelAr: 'قيد التأكيد', color: '#D97706' },
  checked_out: { labelEn: 'Checked Out', labelAr: 'تم المغادرة', color: '#475569' },
  cancelled: { labelEn: 'Cancelled', labelAr: 'ملغي', color: '#DC2626' },
  no_show: { labelEn: 'No Show', labelAr: 'عدم حضور', color: '#78716C' },
  expired: { labelEn: 'Expired', labelAr: 'منتهي', color: '#A8A29E' },
};

const SOURCE_LABELS: Record<string, { en: string; ar: string }> = {
  direct_web: { en: 'Direct Website', ar: 'الموقع المباشر' },
  phone: { en: 'Reception Phone', ar: 'هاتف الاستقبال' },
  walk_in: { en: 'Walk-in Guest', ar: 'حضور مباشر' },
  ota_sync: { en: 'Channel Sync', ar: 'قنوات الحجز' },
};

export function OverviewAnalyticsSection({
  locale,
  theme,
  currency,
  range,
  onChangeRange,
  analytics,
  onQuickNavigate,
}: {
  locale: Locale;
  theme: ThemeMode;
  currency: string;
  range: '14d' | 'upcoming14d' | '30d';
  onChangeRange: (r: '14d' | 'upcoming14d' | '30d') => void;
  analytics: OverviewAnalyticsData;
  onQuickNavigate: (tab: 'bookings' | 'rooms' | 'rates' | 'content' | 'reports') => void;
}) {
  const [metricMode, setMetricMode] = useState<'revenue' | 'occupancy'>('revenue');
  const [exportingPdf, setExportingPdf] = useState(false);
  const { notify } = useToast();

  const handleExportMonthlyPdf = async () => {
    setExportingPdf(true);
    try {
      const { fileName, monthLabel } = await exportMonthlyRevenuePdf({
        fallbackCurrency: currency,
        fallbackAnalytics: analytics,
      });
      notify({
        tone: 'success',
        title: locale === 'ar' ? 'تم تصدير تقرير PDF' : 'Monthly PDF Downloaded',
        description:
          locale === 'ar'
            ? `تم حفظ ملخص إيرادات ${monthLabel} (${fileName}).`
            : `${monthLabel} revenue summary saved as ${fileName}.`,
      });
    } catch (err: any) {
      notify({
        tone: 'error',
        title: locale === 'ar' ? 'تعذر إنشاء ملف PDF' : 'PDF Export Failed',
        description: err?.message || 'Unable to generate monthly PDF summary.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const isDark = theme === 'dark';
  const gridStroke = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(28,25,23,0.08)';
  const axisTickColor = isDark ? '#A8A29E' : '#57534E';
  const accentPrimary = isDark ? '#C89B68' : '#8F6235';
  const accentSecondary = isDark ? '#60A5FA' : '#334155';
  const barMuted = isDark ? 'rgba(200,155,104,0.35)' : 'rgba(143,98,53,0.28)';

  const totalWindowBookings = analytics.dailySeries.reduce((s, d) => s + d.bookings, 0);
  const totalWindowRevenue = analytics.dailySeries.reduce((s, d) => s + d.revenue, 0);
  const peakOccupancy = analytics.dailySeries.reduce((m, d) => Math.max(m, d.occupancyRate), 0);

  const statusTotal = analytics.statusBreakdown.reduce((s, item) => s + item.count, 0);
  const pieData = analytics.statusBreakdown.map((s) => {
    const meta = STATUS_META[s.status] || {
      labelEn: s.status.replace(/_/g, ' '),
      labelAr: s.status,
      color: '#78716C',
    };
    return {
      ...s,
      name: locale === 'ar' ? meta.labelAr : meta.labelEn,
      color: meta.color,
      share: statusTotal > 0 ? Math.round((s.count / statusTotal) * 100) : 0,
    };
  });

  const roomChartData = analytics.roomTypeBreakdown.map((rt) => ({
    ...rt,
    shortName: (locale === 'ar' ? rt.nameAr : rt.nameEn)
      .replace('Room', '')
      .replace('غرفة', '')
      .trim(),
  }));

  return (
    <div className="space-y-6">
      {/* Row 1: Revenue & Booking Volume Chart (8 cols) + Reservation Mix Donut (4 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <EditorialReveal className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917] lg:col-span-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-100 pb-4 dark:border-stone-800">
            <div>
              <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
                {locale === 'ar'
                  ? 'إيرادات الغرف وإحصائيات الحجز اليومية'
                  : 'Booking Statistics & Daily Revenue Trend'}
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                <span className="font-mono-tabular font-medium text-stone-800 dark:text-stone-200">
                  {totalWindowRevenue.toLocaleString(undefined, { maximumFractionDigits: 2 })} {currency}
                </span>
                <span aria-hidden="true"> · </span>
                <span className="font-mono-tabular">{totalWindowBookings}</span>{' '}
                {locale === 'ar' ? 'حجوزات ضمن النافذة' : 'stays in window'}
                <span aria-hidden="true"> · </span>
                {locale === 'ar' ? 'ذروة الإشغال' : 'Peak occupancy'}{' '}
                <span className="font-mono-tabular">{peakOccupancy}%</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Metric Switcher */}
              <div
                role="group"
                aria-label="Chart metric view"
                className="flex items-center rounded-lg border border-stone-200 bg-[#FAF8F5] p-0.5 text-[11px] dark:border-stone-800 dark:bg-[#12100E]"
              >
                <button
                  type="button"
                  onClick={() => setMetricMode('revenue')}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1 font-medium transition-colors ${
                    metricMode === 'revenue'
                      ? 'bg-white text-stone-900 shadow-xs dark:bg-[#1C1917] dark:text-stone-100'
                      : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  {locale === 'ar' ? 'الإيرادات والحجوزات' : 'Revenue & Bookings'}
                </button>
                <button
                  type="button"
                  onClick={() => setMetricMode('occupancy')}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1 font-medium transition-colors ${
                    metricMode === 'occupancy'
                      ? 'bg-white text-stone-900 shadow-xs dark:bg-[#1C1917] dark:text-stone-100'
                      : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  {locale === 'ar' ? 'نسبة الإشغال والوصول' : 'Occupancy % & Check-ins'}
                </button>
              </div>

              {/* Horizon Switcher */}
              <div
                role="group"
                aria-label="Date horizon"
                className="flex items-center rounded-lg border border-stone-200 bg-[#FAF8F5] p-0.5 text-[11px] dark:border-stone-800 dark:bg-[#12100E]"
              >
                {[
                  { id: '14d' as const, en: '14 Days', ar: '١٤ يوماً' },
                  { id: 'upcoming14d' as const, en: 'Next 14d', ar: 'القادم ١٤' },
                  { id: '30d' as const, en: '30 Days', ar: '٣٠ يوماً' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChangeRange(item.id)}
                    className={`whitespace-nowrap rounded-md px-2.5 py-1 font-medium transition-colors ${
                      range === item.id
                        ? 'bg-[#8F6235] text-white dark:bg-[#C89B68] dark:text-[#12100E]'
                        : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    {locale === 'ar' ? item.ar : item.en}
                  </button>
                ))}
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={exportingPdf}
                onClick={() => void handleExportMonthlyPdf()}
                className="h-7 px-2.5 text-[11px]"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span className="whitespace-nowrap">
                  {locale === 'ar' ? 'تصدير PDF الشهري' : 'Export Monthly PDF'}
                </span>
              </Button>
            </div>
          </div>

          <div className="mt-5 h-[290px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={analytics.dailySeries}
                margin={{ top: 10, right: 8, left: -12, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="nmRevenueFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={accentPrimary} stopOpacity={0.28} />
                    <stop offset="95%" stopColor={accentPrimary} stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="nmOccupancyFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#16A34A" stopOpacity={0.26} />
                    <stop offset="95%" stopColor="#16A34A" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: axisTickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  interval={range === '30d' ? 3 : 1}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fill: axisTickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) =>
                    metricMode === 'occupancy' ? `${v}%` : `${v}`
                  }
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  allowDecimals={false}
                  tick={{ fill: axisTickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <RechartsTooltip
                  content={<ChartTooltipCard currency={currency} locale={locale} />}
                />
                {metricMode === 'revenue' ? (
                  <>
                    <Bar
                      yAxisId="right"
                      dataKey="bookings"
                      name={locale === 'ar' ? 'الحجوزات' : 'Bookings'}
                      fill={barMuted}
                      radius={[4, 4, 0, 0]}
                      barSize={range === '30d' ? 10 : 16}
                    />
                    <Area
                      yAxisId="left"
                      type="monotone"
                      dataKey="revenue"
                      name={locale === 'ar' ? 'الإيراد' : 'Revenue'}
                      stroke={accentPrimary}
                      strokeWidth={2.2}
                      fillOpacity={1}
                      fill="url(#nmRevenueFill)"
                    />
                  </>
                ) : (
                  <>
                    <Bar
                      yAxisId="right"
                      dataKey="checkIns"
                      name={locale === 'ar' ? 'تسجيل الوصول' : 'Check-ins'}
                      fill={accentSecondary}
                      fillOpacity={0.35}
                      radius={[4, 4, 0, 0]}
                      barSize={range === '30d' ? 10 : 16}
                    />
                    <Area
                      yAxisId="left"
                      type="monotone"
                      dataKey="occupancyRate"
                      name={locale === 'ar' ? 'نسبة الإشغال' : 'Occupancy'}
                      stroke="#16A34A"
                      strokeWidth={2.2}
                      fillOpacity={1}
                      fill="url(#nmOccupancyFill)"
                    />
                  </>
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {totalWindowRevenue === 0 && totalWindowBookings === 0 && (
            <p className="mt-3 border-t border-stone-100 pt-3 text-xs text-stone-500 dark:border-stone-800">
              {locale === 'ar'
                ? 'لا توجد حجوزات أو إيرادات مسجلة في هذه الفترة بعد — تظهر هنا تلقائياً عند تسجيل أي حجز مباشر.'
                : 'No bookings or configured room revenue recorded inside this date window yet — direct bookings and confirmed front-desk stays plot automatically here.'}
            </p>
          )}
        </EditorialReveal>

        {/* Reservation Status Breakdown Donut */}
        <EditorialReveal
          delay={0.05}
          className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917] lg:col-span-4"
        >
          <div>
            <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
              {locale === 'ar' ? 'توزيع حالات الحجز' : 'Reservation Status Mix'}
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              {locale === 'ar'
                ? 'إجمالي الحجوزات المسجلة بقاعدة البيانات'
                : 'All-time PostgreSQL reservation ledger'}
            </p>
          </div>

          {pieData.length > 0 ? (
            <>
              <div className="relative my-2 h-[195px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="count"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={54}
                      outerRadius={78}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {pieData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <RechartsTooltip
                      content={<ChartTooltipCard currency={currency} locale={locale} />}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono-tabular text-2xl font-semibold text-stone-900 dark:text-stone-100">
                    {statusTotal}
                  </span>
                  <span className="text-[11px] text-stone-500">
                    {locale === 'ar' ? 'إجمالي' : 'Bookings'}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-stone-100 text-xs dark:divide-stone-800">
                {pieData.map((item) => (
                  <div key={item.status} className="flex items-center justify-between py-2">
                    <span className="flex items-center gap-2 text-stone-700 dark:text-stone-300">
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: item.color }}
                      />
                      <span>{item.name}</span>
                    </span>
                    <span className="font-mono-tabular text-stone-900 dark:text-stone-100">
                      {item.count}{' '}
                      <span className="text-stone-400">({item.share}%)</span>
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center py-10 text-center text-xs text-stone-500">
              <Calendar className="mb-2 h-6 w-6 text-stone-400" />
              <p className="font-medium text-stone-700 dark:text-stone-300">
                {locale === 'ar' ? 'لا توجد حجوزات حتى الآن' : 'No Reservations Recorded Yet'}
              </p>
              <p className="mt-1 max-w-xs leading-relaxed">
                {locale === 'ar'
                  ? 'بمجرد استلام طلبات الحجز من صفحة الحجز المباشر ستظهر النسب هنا.'
                  : 'Status distribution and booking channels populate as guests reserve rooms.'}
              </p>
            </div>
          )}
        </EditorialReveal>
      </div>

      {/* Row 2: Room Category Revenue & Capacity (7 cols) + Operational Pulse & Channel Mix (5 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <EditorialReveal
          delay={0.08}
          className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917] lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4 dark:border-stone-800">
            <div>
              <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
                {locale === 'ar'
                  ? 'أداء فئات الغرف (الليالي والإيرادات)'
                  : 'Room Category Performance & Inventory'}
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                {locale === 'ar'
                  ? 'مقارنة الحجوزات والإيرادات لكل نوع غرفة في الفندق'
                  : 'Active units, sold nights, and recorded revenue across hotel room types'}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => onQuickNavigate('rates')}>
              {locale === 'ar' ? 'إدارة الأسعار' : 'Configure Rates'}
            </Button>
          </div>

          <div className="mt-5 h-[250px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={roomChartData}
                margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                <XAxis
                  dataKey="shortName"
                  tick={{ fill: axisTickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fill: axisTickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  allowDecimals={false}
                  tick={{ fill: axisTickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <RechartsTooltip
                  content={<ChartTooltipCard currency={currency} locale={locale} />}
                />
                <Bar
                  yAxisId="left"
                  dataKey="revenue"
                  name={locale === 'ar' ? 'الإيراد' : 'Revenue'}
                  fill={accentPrimary}
                  radius={[4, 4, 0, 0]}
                  barSize={22}
                />
                <Bar
                  yAxisId="right"
                  dataKey="nightsSold"
                  name={locale === 'ar' ? 'الليالي المباعة' : 'Nights Sold'}
                  fill={accentSecondary}
                  fillOpacity={0.45}
                  radius={[4, 4, 0, 0]}
                  barSize={16}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </EditorialReveal>

        {/* Operational Pulse & Direct Channel Breakdown */}
        <EditorialReveal
          delay={0.12}
          className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917] lg:col-span-5"
        >
          <div>
            <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
              {locale === 'ar' ? 'نبض التشغيل والقنوات' : 'Operational Pulse & Channels'}
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              {locale === 'ar'
                ? 'مؤشرات الإقامة القادمة والرسائل المعلقة'
                : 'Upcoming 7-day forecast, guest feedback, and booking origins'}
            </p>

            <div className="mt-4 divide-y divide-stone-100 text-xs dark:divide-stone-800">
              <div className="flex items-center justify-between py-2.5">
                <span className="flex items-center gap-2 text-stone-600 dark:text-stone-400">
                  <TrendingUp className="h-3.5 w-3.5 text-[#8F6235] dark:text-[#C89B68]" />
                  <span>{locale === 'ar' ? 'الوصول المتوقع (٧ أيام)' : '7-Day Projected Arrivals'}</span>
                </span>
                <span className="font-mono-tabular font-semibold text-stone-900 dark:text-stone-100">
                  {analytics.pulse.upcoming7dArrivals}{' '}
                  <span className="text-stone-400">
                    ({analytics.pulse.projected7dRevenue.toLocaleString()} {currency})
                  </span>
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="text-stone-600 dark:text-stone-400">
                  {locale === 'ar' ? 'متوسط مدة الإقامة' : 'Average Length of Stay'}
                </span>
                <span className="font-mono-tabular font-semibold text-stone-900 dark:text-stone-100">
                  {analytics.pulse.avgLengthOfStay} {locale === 'ar' ? 'ليالٍ' : 'nights'}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="text-stone-600 dark:text-stone-400">
                  {locale === 'ar' ? 'إجمالي النزلاء المسجلين' : 'Guest Profiles Directory'}
                </span>
                <span className="font-mono-tabular font-semibold text-stone-900 dark:text-stone-100">
                  {analytics.pulse.totalGuestsCount}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="flex items-center gap-2 text-stone-600 dark:text-stone-400">
                  <Star className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  <span>{locale === 'ar' ? 'تقييمات بانتظار المراجعة' : 'Pending Guest Reviews'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onQuickNavigate('content')}
                  className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-[#8F6235] hover:underline dark:text-[#C89B68]"
                >
                  <span>{analytics.pulse.pendingReviewsCount}</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="flex items-center gap-2 text-stone-600 dark:text-stone-400">
                  <MessageSquare className="h-3.5 w-3.5 text-stone-500" />
                  <span>{locale === 'ar' ? 'المبالغ المستردة المسجلة' : 'Total Recorded Refunds'}</span>
                </span>
                <span className="font-mono-tabular font-semibold text-stone-900 dark:text-stone-100">
                  {analytics.pulse.totalRefunded} {currency}
                </span>
              </div>
            </div>
          </div>

          {analytics.sourceBreakdown.length > 0 && (
            <div className="mt-4 border-t border-stone-100 pt-3 dark:border-stone-800">
              <p className="mb-2 text-[11px] font-medium text-stone-500">
                {locale === 'ar' ? 'مصادر الحجز' : 'Booking Source Distribution'}
              </p>
              <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
                {analytics.sourceBreakdown.map((src) => {
                  const lbl = SOURCE_LABELS[src.source] || { en: src.source, ar: src.source };
                  return (
                    <span key={src.source} className="text-stone-600 dark:text-stone-400">
                      {locale === 'ar' ? lbl.ar : lbl.en}:{' '}
                      <strong className="font-mono-tabular text-stone-900 dark:text-stone-100">
                        {src.count}
                      </strong>
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </EditorialReveal>
      </div>
    </div>
  );
}

export function ReportsAnalyticsCharts({
  locale,
  theme,
  currency,
  roomPerformance,
  dailyBreakdown,
}: {
  locale: Locale;
  theme: ThemeMode;
  currency: string;
  roomPerformance: Array<{
    roomTypeId: number;
    nameEn: string;
    nameAr: string;
    bookingsCount: number;
    nightsSold?: number;
    revenue: string | number;
  }>;
  dailyBreakdown: Array<{
    date: string;
    bookings: number;
    revenue: number;
    nights: number;
  }>;
}) {
  const isDark = theme === 'dark';
  const gridStroke = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(28,25,23,0.08)';
  const axisTickColor = isDark ? '#A8A29E' : '#57534E';
  const accentPrimary = isDark ? '#C89B68' : '#8F6235';

  const normalizedRoomPerf = roomPerformance.map((r) => ({
    ...r,
    shortName: (locale === 'ar' ? r.nameAr : r.nameEn)
      .replace('Room', '')
      .replace('غرفة', '')
      .trim(),
    revenueNum: Number(r.revenue || 0),
  }));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]">
        <h3 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
          {locale === 'ar' ? 'الإيرادات حسب تواريخ الوصول' : 'Check-in Revenue Timeline'}
        </h3>
        <p className="mt-0.5 text-xs text-stone-500">
          {locale === 'ar'
            ? 'إجمالي الإيرادات اليومية ضمن النطاق المحدد'
            : 'Booked revenue across filtered check-in dates'}
        </p>

        <div className="mt-4 h-[230px] w-full" dir="ltr">
          {dailyBreakdown.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-stone-500">
              {locale === 'ar'
                ? 'لا توجد بيانات إيرادات في النطاق الزمني المحدد.'
                : 'No check-in revenue data inside this selected date range.'}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={dailyBreakdown}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="nmReportArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={accentPrimary} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={accentPrimary} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: axisTickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: axisTickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <RechartsTooltip
                  content={<ChartTooltipCard currency={currency} locale={locale} />}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name={locale === 'ar' ? 'الإيراد' : 'Revenue'}
                  stroke={accentPrimary}
                  strokeWidth={2}
                  fill="url(#nmReportArea)"
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]">
        <h3 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
          {locale === 'ar' ? 'الإيرادات والحجوزات حسب فئة الغرفة' : 'Revenue & Bookings by Room Category'}
        </h3>
        <p className="mt-0.5 text-xs text-stone-500">
          {locale === 'ar'
            ? 'تفصيل الأداء المالي لكل فئة غرفة'
            : 'Gross room revenue and reservation count per room type'}
        </p>

        <div className="mt-4 h-[230px] w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={normalizedRoomPerf}
              margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
              <XAxis
                dataKey="shortName"
                tick={{ fill: axisTickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: axisTickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <RechartsTooltip
                content={<ChartTooltipCard currency={currency} locale={locale} />}
              />
              <Bar
                dataKey="revenueNum"
                name={locale === 'ar' ? 'الإيراد' : 'Revenue'}
                fill={accentPrimary}
                radius={[4, 4, 0, 0]}
                barSize={24}
              />
              <Bar
                dataKey="bookingsCount"
                name={locale === 'ar' ? 'الحجوزات' : 'Bookings'}
                fill="#475569"
                fillOpacity={0.45}
                radius={[4, 4, 0, 0]}
                barSize={16}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
