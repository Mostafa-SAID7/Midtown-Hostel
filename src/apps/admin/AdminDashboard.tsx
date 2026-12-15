import { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BarChart3,
  BedDouble,
  CalendarCheck2,
  ChevronDown,
  FileText,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Shield,
  Sun,
  Tag,
  Users,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from '../../lib/firebase';
import type { Locale, StaffUserProfile, ThemeMode } from '../../shared/types';
import {
  Alert,
  Button,
  DataTable,
  Drawer,
  DropdownMenu,
  Skeleton,
  Tabs,
  Tooltip,
  type DataColumn,
} from '../../components/ui';
import {
  AdminBookingsPanel,
  AdminGuestsPanel,
  AdminRatesPanel,
  AdminRoomsPanel,
} from './AdminOperationsPanels';
import {
  AdminContentPanel,
  AdminMediaPanel,
  AdminSettingsReportsPanel,
  AdminStaffPanel,
} from './AdminCmsMediaPanels';
import { OverviewAnalyticsSection } from './AdminAnalyticsCharts';
import { PWAInstallButton } from '../../pwa/PWAControls';
import { PageTransition, StaggerGrid, StaggerItem } from '../../components/MotionPrimitives';

type AdminTab =
  | 'overview'
  | 'bookings'
  | 'rooms'
  | 'rates'
  | 'guests'
  | 'content'
  | 'media'
  | 'staff'
  | 'reports';

interface AdminDashboardProps {
  locale: Locale;
  theme: ThemeMode;
  onNavigatePublic: () => void;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
}

export function AdminDashboard({
  locale,
  theme,
  onNavigatePublic,
  onToggleLocale,
  onToggleTheme,
}: AdminDashboardProps) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [staffProfile, setStaffProfile] = useState<StaffUserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [overviewSubTab, setOverviewSubTab] = useState('recent');
  const [overviewRange, setOverviewRange] = useState<'14d' | 'upcoming14d' | '30d'>('14d');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [overview, setOverview] = useState<any | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFirebaseUser(u);
      setAuthReady(true);
      if (u) {
        try {
          setAuthError(null);
          const res = await authFetch('/api/v1/admin/me');
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Access denied');
          setStaffProfile(data.user);
        } catch (err: any) {
          setAuthError(err.message);
          setStaffProfile(null);
        }
      } else {
        setStaffProfile(null);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!staffProfile || activeTab !== 'overview') return;
    let active = true;
    setOverviewLoading(true);
    authFetch(`/api/v1/admin/overview?range=${overviewRange}`)
      .then((r) => r.json())
      .then((d) => {
        if (active) setOverview(d);
      })
      .finally(() => {
        if (active) setOverviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [staffProfile, activeTab, overviewRange]);

  const handleLogin = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setAuthError(err?.message || 'Sign-in cancelled or failed.');
    }
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-6 dark:bg-[#12100E]">
        <div className="w-full max-w-sm space-y-3">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (!firebaseUser || !staffProfile) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF8F5] px-6 dark:bg-[#12100E]">
        <div className="w-full max-w-md space-y-6 rounded-xl border border-stone-200 bg-white p-8 dark:border-stone-800 dark:bg-[#1C1917]">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#8F6235] dark:text-[#C89B68]">
              New Midtown Cairo · Hotel Operations
            </p>
            <h1 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-100">
              {locale === 'ar' ? 'تسجيل دخول لوحة الإدارة' : 'Staff Console Sign In'}
            </h1>
            <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-400">
              {locale === 'ar'
                ? 'سجل الدخول بحساب Google المعتمد للوصول إلى إدارة الغرف والحجوزات والأسعار.'
                : 'Authenticate with your authorized Google account to access Front Desk, Reservations, Rates, and CMS controls.'}
            </p>
          </div>

          {authError && (
            <Alert tone="error" title="Authentication Error">
              {authError}
            </Alert>
          )}

          <div className="space-y-3">
            <Button onClick={handleLogin} size="lg" className="w-full">
              {locale === 'ar' ? 'تسجيل الدخول عبر Google' : 'Continue with Google'}
            </Button>
            <Button variant="ghost" size="sm" onClick={onNavigatePublic} className="w-full">
              {locale === 'ar' ? 'العودة إلى الموقع العام' : 'Return to Public Hotel Website'}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AdminTab; labelEn: string; labelAr: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', labelEn: 'Front Desk & KPIs', labelAr: 'الاستقبال والمؤشرات', icon: LayoutDashboard },
    { id: 'bookings', labelEn: 'Bookings', labelAr: 'الحجوزات', icon: CalendarCheck2 },
    { id: 'rooms', labelEn: 'Rooms & Housekeeping', labelAr: 'الغرف والتدبير', icon: BedDouble },
    { id: 'rates', labelEn: 'Rates & Promos', labelAr: 'الأسعار والعروض', icon: Tag },
    { id: 'guests', labelEn: 'Guests', labelAr: 'النزلاء', icon: Users },
    { id: 'content', labelEn: 'CMS & Reviews', labelAr: 'المحتوى والتقييمات', icon: FileText },
    { id: 'media', labelEn: 'Media Library', labelAr: 'مكتبة الصور', icon: ImageIcon },
    { id: 'staff', labelEn: 'Staff & RBAC', labelAr: 'الموظفون والصلاحيات', icon: Shield },
    { id: 'reports', labelEn: 'Reports & Settings', labelAr: 'التقارير والإعدادات', icon: BarChart3 },
  ];

  const renderSidebarNav = () => (
    <div className="flex h-full flex-col">
      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setSidebarOpen(false);
              }}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#8F6235] text-white dark:bg-[#C89B68] dark:text-[#12100E]'
                  : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800/60'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{locale === 'ar' ? item.labelAr : item.labelEn}</span>
            </button>
          );
        })}
      </nav>

      <div className="space-y-2 border-t border-stone-200 p-4 text-xs dark:border-stone-800">
        <p className="truncate font-semibold">{staffProfile.fullName || staffProfile.email}</p>
        <p className="truncate text-stone-500">
          {locale === 'ar' ? staffProfile.roleNameAr : staffProfile.roleNameEn}
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <PWAInstallButton locale={locale} compact />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void logOut()}
            className="px-0 text-stone-600 hover:bg-transparent hover:text-red-700 dark:text-stone-400"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{locale === 'ar' ? 'تسجيل الخروج' : 'Sign Out'}</span>
          </Button>
        </div>
      </div>
    </div>
  );

  const kpis = overview?.kpis;

  const overviewBookingColumns: DataColumn<any>[] = [
    {
      key: 'ref',
      header: 'Reference',
      render: (row) => (
        <span className="font-mono-tabular font-semibold text-[#8F6235] dark:text-[#C89B68]">
          {row.booking.bookingReference}
        </span>
      ),
    },
    {
      key: 'guest',
      header: 'Guest',
      render: (row) => (
        <div>
          <p className="font-medium text-stone-900 dark:text-stone-100">{row.guestName}</p>
          <p className="text-stone-500">{row.guestEmail}</p>
        </div>
      ),
    },
    {
      key: 'dates',
      header: 'Stay',
      render: (row) => (
        <span className="font-mono-tabular">
          {row.booking.checkInDate} → {row.booking.checkOutDate} ({row.booking.nights}n)
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      align: 'end',
      render: (row) => (
        <span className="font-medium capitalize text-stone-700 dark:text-stone-300">
          {row.booking.status.replace(/_/g, ' ')}
        </span>
      ),
    },
  ];

  return (
    <div className="flex min-h-screen bg-[#FAF8F5] text-stone-900 dark:bg-[#12100E] dark:text-stone-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-e border-stone-200 bg-white dark:border-stone-800 dark:bg-[#171411] lg:flex">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <button
            type="button"
            onClick={onNavigatePublic}
            className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100"
          >
            New Midtown
          </button>
        </div>
        {renderSidebarNav()}
      </aside>

      {/* Mobile Navigation Drawer */}
      <Drawer
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        title="New Midtown · Operations"
        side="start"
      >
        {renderSidebarNav()}
      </Drawer>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-stone-200 bg-white px-6 py-3.5 dark:border-stone-800 dark:bg-[#171411]">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              aria-label="Open navigation menu"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </Button>
            <div className="text-xs text-stone-500">
              <span>Operations</span>
              <span className="mx-2">/</span>
              <span className="font-semibold text-stone-900 dark:text-stone-100">
                {navItems.find((i) => i.id === activeTab)?.[locale === 'ar' ? 'labelAr' : 'labelEn']}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <PWAInstallButton locale={locale} compact />
            <DropdownMenu
              align="end"
              ariaLabel="Quick workspace actions"
              trigger={
                <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 px-3 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-300 dark:hover:bg-stone-800">
                  <Globe className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{staffProfile.fullName || 'Workspace'}</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                </span>
              }
              items={[
                {
                  id: 'locale',
                  label: locale === 'ar' ? 'Switch to English' : 'التبديل للعربية',
                  icon: <Globe className="h-3.5 w-3.5" />,
                  onSelect: onToggleLocale,
                },
                {
                  id: 'theme',
                  label: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
                  icon: theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />,
                  onSelect: onToggleTheme,
                },
                { type: 'separator', id: 'sep' },
                {
                  id: 'logout',
                  label: locale === 'ar' ? 'تسجيل الخروج' : 'Sign Out',
                  icon: <LogOut className="h-3.5 w-3.5" />,
                  danger: true,
                  onSelect: () => void logOut(),
                },
              ]}
            />
            <Button variant="secondary" size="sm" onClick={onNavigatePublic}>
              {locale === 'ar' ? 'عرض الموقع' : 'Public Site'}
            </Button>
          </div>
        </header>

        <main className="flex-1 p-6">
          <AnimatePresence mode="wait">
            <PageTransition routeKey={activeTab}>
              {activeTab === 'overview' && (
                <div className="space-y-8">
                  {overviewLoading || !kpis ? (
                    <div className="space-y-6">
                      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                        {Array.from({ length: 4 }).map((_, i) => (
                          <Skeleton key={i} className="h-28 w-full rounded-xl" />
                        ))}
                      </div>
                      <Skeleton className="h-44 w-full rounded-xl" />
                    </div>
                  ) : (
                    <>
                      <StaggerGrid className="grid grid-cols-2 gap-4 md:grid-cols-4">
                        <StaggerItem hoverLift className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1917]">
                          <p className="text-xs text-stone-500">
                            {locale === 'ar' ? 'نسبة الإشغال' : 'Occupancy Rate'}
                          </p>
                          <p className="font-mono-tabular mt-1 text-2xl font-semibold">{kpis.occupancyRate}%</p>
                          <p className="font-mono-tabular mt-1 text-[11px] text-stone-500">
                            {kpis.availableRooms} / {kpis.totalUsableRooms}{' '}
                            {locale === 'ar' ? 'غرفة متاحة اليوم' : 'rooms free today'}
                          </p>
                        </StaggerItem>
                        <StaggerItem hoverLift className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1917]">
                          <p className="text-xs text-stone-500">
                            {locale === 'ar' ? 'وصول / مغادرة اليوم' : 'Today Arrivals / Departures'}
                          </p>
                          <p className="font-mono-tabular mt-1 text-2xl font-semibold">
                            {kpis.todaysArrivals} / {kpis.todaysDepartures}
                          </p>
                          <p className="font-mono-tabular mt-1 text-[11px] text-stone-500">
                            {kpis.pendingReservations}{' '}
                            {locale === 'ar' ? 'بانتظار التأكيد' : 'pending confirmation'}
                          </p>
                        </StaggerItem>
                        <StaggerItem hoverLift className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1917]">
                          <div className="flex items-center gap-1.5 text-xs text-stone-500">
                            <span>{locale === 'ar' ? 'الإيراد المسجل' : 'Recorded Revenue'}</span>
                            <Tooltip content="Calculated strictly from non-cancelled bookings with configured rates.">
                              <HelpCircle className="h-3.5 w-3.5" />
                            </Tooltip>
                          </div>
                          <p className="font-mono-tabular mt-1 text-2xl font-semibold">
                            {kpis.totalRevenue} {kpis.currency}
                          </p>
                          <p className="font-mono-tabular mt-1 text-[11px] text-stone-500">
                            ADR: {kpis.adr !== null ? `${kpis.adr} ${kpis.currency}` : 'Pending rates'}
                            {kpis.revpar !== null ? ` · RevPAR: ${kpis.revpar}` : ''}
                          </p>
                        </StaggerItem>
                        <StaggerItem hoverLift className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1917]">
                          <p className="text-xs text-stone-500">
                            {locale === 'ar' ? 'إجمالي الحجوزات' : 'Total Bookings'}
                          </p>
                          <p className="font-mono-tabular mt-1 text-2xl font-semibold">{kpis.totalBookings}</p>
                          <p className="font-mono-tabular mt-1 text-[11px] text-stone-500">
                            {locale === 'ar' ? 'مؤكد' : 'Confirmed'}: {kpis.confirmedReservations} ·{' '}
                            {locale === 'ar' ? 'ملغي' : 'Cancelled'}: {kpis.cancelledReservations}
                          </p>
                        </StaggerItem>
                      </StaggerGrid>

                      {/* Detailed Booking Statistics & Revenue Charts (Recharts) */}
                      {overview?.analytics && (
                        <OverviewAnalyticsSection
                          locale={locale}
                          theme={theme}
                          currency={kpis.currency}
                          range={overviewRange}
                          onChangeRange={setOverviewRange}
                          analytics={overview.analytics}
                          onQuickNavigate={(tab) => setActiveTab(tab)}
                        />
                      )}

                      {/* Housekeeping Readiness Bar */}
                      <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <h2 className="font-display text-lg font-semibold">Housekeeping & Room Readiness</h2>
                          <Button variant="outline" size="sm" onClick={() => setActiveTab('rooms')}>
                            Manage Units
                          </Button>
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
                          <div>
                            <p className="text-stone-500">Clean</p>
                            <p className="font-mono-tabular text-xl font-semibold text-emerald-700 dark:text-emerald-400">
                              {overview.housekeepingSummary.clean}
                            </p>
                          </div>
                          <div>
                            <p className="text-stone-500">Dirty</p>
                            <p className="font-mono-tabular text-xl font-semibold text-amber-700 dark:text-amber-400">
                              {overview.housekeepingSummary.dirty}
                            </p>
                          </div>
                          <div>
                            <p className="text-stone-500">Inspecting</p>
                            <p className="font-mono-tabular text-xl font-semibold">
                              {overview.housekeepingSummary.inspecting}
                            </p>
                          </div>
                          <div>
                            <p className="text-stone-500">Maintenance</p>
                            <p className="font-mono-tabular text-xl font-semibold text-red-700 dark:text-red-400">
                              {overview.housekeepingSummary.maintenance}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Front Desk Live Queue Tabs + DataTable */}
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <Tabs
                            activeId={overviewSubTab}
                            onChange={setOverviewSubTab}
                            items={[
                              {
                                id: 'recent',
                                label: 'Recent Bookings',
                                badge: overview.recentBookings?.length || 0,
                              },
                              {
                                id: 'arrivals',
                                label: "Today's Arrivals",
                                badge: overview.arrivalsList?.length || 0,
                              },
                              {
                                id: 'departures',
                                label: "Today's Departures",
                                badge: overview.departuresList?.length || 0,
                              },
                            ]}
                          />
                          <Button variant="ghost" size="sm" onClick={() => setActiveTab('bookings')}>
                            Open Full Reservations Console →
                          </Button>
                        </div>

                        <DataTable
                          data={
                            overviewSubTab === 'arrivals'
                              ? overview.arrivalsList || []
                              : overviewSubTab === 'departures'
                                ? overview.departuresList || []
                                : overview.recentBookings || []
                          }
                          columns={overviewBookingColumns}
                          rowKey={(row) => row.booking.id}
                          pageSize={8}
                          emptyTitle="No activity in this queue"
                          emptyDescription="Reservations scheduled for today will populate automatically."
                        />
                      </div>

                      {/* Integration Status */}
                      <Alert tone="info" title="External Channel Manager & Payment Status">
                        {overview.integrations?.channelManager?.message}
                      </Alert>
                    </>
                  )}
                </div>
              )}

              {activeTab === 'bookings' && <AdminBookingsPanel locale={locale} />}
              {activeTab === 'rooms' && <AdminRoomsPanel locale={locale} />}
              {activeTab === 'rates' && <AdminRatesPanel locale={locale} />}
              {activeTab === 'guests' && <AdminGuestsPanel />}
              {activeTab === 'content' && <AdminContentPanel locale={locale} />}
              {activeTab === 'media' && <AdminMediaPanel />}
              {activeTab === 'staff' && <AdminStaffPanel />}
              {activeTab === 'reports' && <AdminSettingsReportsPanel locale={locale} theme={theme} />}
            </PageTransition>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
