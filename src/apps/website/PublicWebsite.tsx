import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  BellRing,
  Briefcase,
  Building2,
  Car,
  Check,
  ChefHat,
  ChevronDown,
  Clock,
  Coffee,
  Globe,
  MapPin,
  Menu,
  Moon,
  Phone,
  Plane,
  Star,
  Sun,
  Users,
  UtensilsCrossed,
  Wifi,
} from 'lucide-react';
import type {
  ContentPageItem,
  FacilityItem,
  FaqItem,
  HotelInfo,
  Locale,
  MediaAssetItem,
  ReviewItem,
  RoomTypeItem,
  ThemeMode,
} from '../../shared/types';
import { formatMoney, UI_COPY } from '../../shared/i18n';
import { ArchitecturalFrame } from '../../components/ArchitecturalFrame';
import { BookingWidget } from './BookingWidget';
import { BookingFlowPage } from './BookingFlowPage';
import {
  AboutPage,
  ExperiencesPage,
  FacilitiesPage,
  HelpCenterPage,
  LocationPage,
  PolicyPage,
  ReviewsPage,
} from './SecondaryPages';
import {
  EditorialReveal,
  PageTransition,
  StaggerGrid,
  StaggerItem,
} from '../../components/MotionPrimitives';
import { useCookieConsent } from '../../components/CookieConsent';
import { PWAInstallButton } from '../../pwa/PWAControls';
import {
  Alert,
  Button,
  Dialog,
  Drawer,
  DropdownMenu,
  EmptyState,
  Field,
  Input,
  Pagination,
  Select,
  Skeleton,
  Tabs,
  Textarea,
  Tooltip,
  useToast,
} from '../../components/ui';

interface PublicWebsiteProps {
  path: string;
  locale: Locale;
  theme: ThemeMode;
  onNavigate: (path: string) => void;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
}

const FACILITY_ICONS: Record<string, typeof Wifi> = {
  Wifi,
  UtensilsCrossed,
  Coffee,
  BellRing,
  Clock,
  Plane,
  Sun,
  Users,
  Briefcase,
  Ban,
  ChefHat,
  Car,
};

export function PublicWebsite({
  path,
  locale,
  theme,
  onNavigate,
  onToggleLocale,
  onToggleTheme,
}: PublicWebsiteProps) {
  const t = UI_COPY[locale];
  const { notify } = useToast();
  const { openPreferences } = useCookieConsent();

  const [hotel, setHotel] = useState<HotelInfo | null>(null);
  const [facilities, setFacilities] = useState<FacilityItem[]>([]);
  const [rooms, setRooms] = useState<RoomTypeItem[]>([]);
  const [pages, setPages] = useState<ContentPageItem[]>([]);
  const [gallery, setGallery] = useState<MediaAssetItem[]>([]);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Room filter tab & sort on /rooms, active photo & lightbox on /rooms/:slug
  const [roomFilter, setRoomFilter] = useState<string>('all');
  const [roomSort, setRoomSort] = useState<string>('featured');
  const [activeRoomPhotoIndex, setActiveRoomPhotoIndex] = useState<number>(0);
  const [roomLightboxOpen, setRoomLightboxOpen] = useState<boolean>(false);

  // Gallery category filter, pagination & Lightbox Dialog state
  const [galleryCategory, setGalleryCategory] = useState<string>('all');
  const [galleryPage, setGalleryPage] = useState<number>(1);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [showAllReviews, setShowAllReviews] = useState<boolean>(false);

  // Contact form state
  const [contactTopic, setContactTopic] = useState<string>('general');
  const [contactForm, setContactForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    subject: '',
    message: '',
  });
  const [contactSent, setContactSent] = useState(false);

  // Direct review form
  const [reviewForm, setReviewForm] = useState({ guestName: '', rating: '5', comment: '' });
  const [reviewSent, setReviewSent] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [hotelRes, roomsRes, contentRes, galleryRes, faqsRes, reviewsRes] =
          await Promise.all([
            fetch('/api/v1/hotel'),
            fetch('/api/v1/rooms'),
            fetch('/api/v1/content'),
            fetch('/api/v1/gallery'),
            fetch('/api/v1/faqs'),
            fetch('/api/v1/reviews'),
          ]);

        if (!active) return;
        const [hData, rData, cData, gData, fData, revData] = await Promise.all([
          hotelRes.json(),
          roomsRes.json(),
          contentRes.json(),
          galleryRes.json(),
          faqsRes.json(),
          reviewsRes.json(),
        ]);
        setHotel(hData.hotel || null);
        setFacilities(hData.facilities || []);
        setRooms(rData.rooms || []);
        setPages(cData.pages || []);
        setGallery(gData.assets || []);
        setFaqs(fData.faqs || []);
        setReviews(revData.reviews || []);
      } catch (err) {
        console.error('Failed loading public website data:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight')
        setLightboxIndex((prev) => (prev !== null && gallery.length ? (prev + 1) % gallery.length : null));
      if (e.key === 'ArrowLeft')
        setLightboxIndex((prev) =>
          prev !== null && gallery.length ? (prev - 1 + gallery.length) % gallery.length : null,
        );
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIndex, gallery.length]);

  const cleanSubPath = path.replace(/^\/(en|ar)/, '') || '/';
  const [routeOnly, queryStr] = cleanSubPath.split('?');
  const urlSearch = new URLSearchParams(queryStr || '');

  const go = (sub: string) => {
    setMobileMenuOpen(false);
    setActiveRoomPhotoIndex(0);
    onNavigate(`/${locale}${sub === '/' ? '' : sub}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const getPage = (slug: string) => pages.find((p) => p.slug === slug);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const topicPrefix =
      contactTopic !== 'general' ? `[${contactTopic.toUpperCase()}] ` : '';
    const res = await fetch('/api/v1/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...contactForm,
        subject: `${topicPrefix}${contactForm.subject}`,
        locale,
      }),
    });
    if (res.ok) {
      setContactSent(true);
      setContactForm({ fullName: '', email: '', phone: '', subject: '', message: '' });
      setContactTopic('general');
      notify({
        tone: 'success',
        title: locale === 'ar' ? 'تم إرسال الرسالة' : 'Message Delivered',
        description: t.messageSent,
      });
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guestName: reviewForm.guestName,
        rating: Number(reviewForm.rating),
        commentEn: locale === 'en' ? reviewForm.comment : undefined,
        commentAr: locale === 'ar' ? reviewForm.comment : undefined,
      }),
    });
    if (res.ok) {
      setReviewSent(true);
      setReviewForm({ guestName: '', rating: '5', comment: '' });
      notify({
        tone: 'success',
        title: locale === 'ar' ? 'شكراً لتقييمك' : 'Review Submitted',
      });
    }
  };

  const heroAsset = gallery.find((g) => g.category === 'hero') || gallery[0] || null;
  const homeContent = getPage('home');

  const filteredGallery = gallery.filter((asset) => {
    if (galleryCategory === 'all') return true;
    if (galleryCategory === 'property') return asset.category === 'gallery' || asset.category === 'hero' || asset.category === 'facility';
    return asset.category === galleryCategory;
  });
  const GALLERY_PAGE_SIZE = 18;
  const pagedGallery = filteredGallery.slice(
    (galleryPage - 1) * GALLERY_PAGE_SIZE,
    galleryPage * GALLERY_PAGE_SIZE,
  );

  const filteredRooms = rooms
    .filter((rm) => {
      if (roomFilter === 'balcony') return rm.viewType === 'balcony';
      if (roomFilter === 'city_view') return rm.viewType === 'city_view';
      if (roomFilter === 'family') return rm.maxGuests >= 3;
      return true;
    })
    .sort((a, b) => {
      if (roomSort === 'area_desc') return b.areaSqm - a.areaSqm;
      if (roomSort === 'guests_desc') return b.maxGuests - a.maxGuests;
      return a.displayOrder - b.displayOrder;
    });

  const renderRoomCard = (room: RoomTypeItem) => (
    <article
      key={room.id}
      className="flex w-full min-w-0 flex-col overflow-hidden rounded-xl border border-stone-200 bg-white transition-colors hover:border-stone-300 dark:border-stone-800 dark:bg-[#1C1917] dark:hover:border-stone-700"
    >
      <div className="min-w-0">
        <ArchitecturalFrame
          image={room.images?.[0] || null}
          title={locale === 'ar' ? room.nameAr : room.nameEn}
          locale={locale}
          aspectClass="aspect-[4/3]"
        />
        <div className="min-w-0 p-5">
          <h3 className="line-clamp-2 break-words font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
            {locale === 'ar' ? room.nameAr : room.nameEn}
          </h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
            <span className="whitespace-nowrap font-mono-tabular">
              {room.areaSqm} {t.sqm}
            </span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">
              {t.maxGuests}: {room.maxGuests}
            </span>
            <span aria-hidden="true">·</span>
            <span className="min-w-0 break-words">{locale === 'ar' ? room.bedConfigAr : room.bedConfigEn}</span>
          </div>
          <p className="mt-3 line-clamp-2 break-words text-sm leading-relaxed text-stone-600 dark:text-stone-400">
            {locale === 'ar' ? room.shortDescAr : room.shortDescEn}
          </p>
        </div>
      </div>

      {/* Footer: the price is one non-wrapping unit, and the actions wrap as a block
          instead of being pushed past the card edge when the column is narrow. */}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-stone-100 px-4 py-3 dark:border-stone-800">
        <div className="min-w-0 text-xs">
          {room.baseRate ? (
            <span className="whitespace-nowrap font-mono-tabular text-sm font-semibold text-stone-900 dark:text-stone-100">
              {formatMoney(room.baseRate, room.currency, locale)}
              <span className="font-sans font-normal text-stone-500 dark:text-stone-400"> {t.perNight}</span>
            </span>
          ) : (
            <span className="block max-w-full text-stone-500 dark:text-stone-400">{t.ratePendingOwner}</span>
          )}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={() => go(`/rooms/${room.slug}`)}>
            {t.viewDetails}
          </Button>
          <Button size="sm" onClick={() => go(`/book?room=${room.slug}`)}>
            {t.bookNow}
          </Button>
        </div>
      </div>
    </article>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF8F5] text-[#1A1715] dark:bg-[#12100E] dark:text-[#F4EFE8]">
      {/* Strict 1-row, 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-stone-200/80 bg-[#FAF8F5]/95 backdrop-blur-sm dark:border-stone-800/80 dark:bg-[#12100E]/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <button
            type="button"
            onClick={() => go('/')}
            className="font-display whitespace-nowrap shrink-0 text-xl font-semibold tracking-tight text-stone-900 dark:text-stone-100"
          >
            {t.brand}
          </button>

          <nav className="hidden items-center gap-6 text-sm font-medium text-stone-600 dark:text-stone-300 md:flex">
            <button
              type="button"
              onClick={() => go('/rooms')}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-stone-900 dark:hover:text-white"
            >
              {t.navRooms}
            </button>
            <button
              type="button"
              onClick={() => go('/facilities')}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-stone-900 dark:hover:text-white"
            >
              {t.navFacilities}
            </button>
            <button
              type="button"
              onClick={() => go('/gallery')}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-stone-900 dark:hover:text-white"
            >
              {t.navGallery}
            </button>
            <button
              type="button"
              onClick={() => go('/experiences')}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-stone-900 dark:hover:text-white"
            >
              {t.navExperiences}
            </button>
            <button
              type="button"
              onClick={() => go('/help')}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-stone-900 dark:hover:text-white"
            >
              {t.navHelp}
            </button>
            <button
              type="button"
              onClick={() => go('/contact')}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-stone-900 dark:hover:text-white"
            >
              {t.navContact}
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Button size="sm" onClick={() => go('/book')} className="hidden md:inline-flex">
              {t.bookStay}
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Open menu"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden"
            >
              <Menu className="h-5 w-5" />
            </Button>
          </div>
        </div>
      </header>

      {/* Reusable Drawer for Mobile Navigation */}
      <Drawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title={t.brand}
        side="end"
      >
        <div className="flex flex-col gap-1.5 text-sm font-medium">
          {[
            { path: '/rooms', label: t.navRooms },
            { path: '/facilities', label: t.navFacilities },
            { path: '/gallery', label: t.navGallery },
            { path: '/experiences', label: t.experiencesHeading },
            { path: '/location', label: t.locationHeading },
            { path: '/about', label: t.navAbout },
            { path: '/reviews', label: t.navReviews },
            { path: '/help', label: t.helpCenterHeading },
            { path: '/contact', label: t.navContact },
            { path: '/reservations', label: t.manageBooking },
          ].map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => go(item.path)}
              className="rounded-lg px-3 py-2.5 text-start text-stone-800 hover:bg-stone-200/60 dark:text-stone-200 dark:hover:bg-stone-800"
            >
              {item.label}
            </button>
          ))}
          <div className="mt-4 flex flex-wrap gap-2 border-t border-stone-200 pt-4 dark:border-stone-800">
            <Button variant="outline" size="sm" onClick={onToggleLocale}>
              <Globe className="h-3.5 w-3.5" />
              <span>{t.languageLabel}</span>
            </Button>
            <Button variant="outline" size="sm" onClick={onToggleTheme}>
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{theme === 'dark' ? t.lightMode : t.darkMode}</span>
            </Button>
            <Button size="sm" onClick={() => go('/book')}>
              {t.bookStay}
            </Button>
            <PWAInstallButton locale={locale} />
          </div>
        </div>
      </Drawer>

      {/* Sub-header Utility Strip with DropdownMenus */}
      <div className="border-b border-stone-200/60 bg-[#F2EFE9]/70 dark:border-stone-800/60 dark:bg-[#181512]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-2 text-xs text-stone-600 dark:text-stone-400">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-[#8F6235] dark:text-[#C89B68]" />
              <span>{hotel ? (locale === 'ar' ? hotel.addressAr : hotel.addressEn) : t.heroKicker}</span>
            </span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="font-mono-tabular hidden sm:inline">
              {hotel?.phonePrimary || '+20 2 23900304'}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <PWAInstallButton locale={locale} compact />
            <DropdownMenu
              ariaLabel="Explore property pages"
              trigger={
                <span className="inline-flex items-center gap-1 font-medium hover:text-stone-900 dark:hover:text-stone-100">
                  <span>{locale === 'ar' ? 'استكشف الفندق' : 'Explore'}</span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </span>
              }
              items={[
                { id: 'about', label: t.navAbout, onSelect: () => go('/about') },
                { id: 'loc', label: t.locationHeading, onSelect: () => go('/location') },
                { id: 'exp', label: t.experiencesHeading, onSelect: () => go('/experiences') },
                { id: 'rev', label: t.reviewsHeading, onSelect: () => go('/reviews') },
                { id: 'help', label: t.helpCenterHeading, onSelect: () => go('/help') },
                { type: 'separator', id: 'sep1' },
                { id: 'res', label: t.manageBooking, onSelect: () => go('/reservations') },
              ]}
            />

            <DropdownMenu
              ariaLabel="Language and preferences"
              trigger={
                <span className="inline-flex items-center gap-1 font-medium hover:text-stone-900 dark:hover:text-stone-100">
                  <Globe className="h-3.5 w-3.5" />
                  <span>{locale === 'ar' ? 'العربية' : 'English'}</span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </span>
              }
              items={[
                {
                  id: 'lang-switch',
                  label: t.languageLabel,
                  icon: <Globe className="h-3.5 w-3.5" />,
                  onSelect: onToggleLocale,
                },
                {
                  id: 'theme-switch',
                  label: theme === 'dark' ? t.lightMode : t.darkMode,
                  icon: theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />,
                  onSelect: onToggleTheme,
                },
                { type: 'separator', id: 'sep-staff' },
                {
                  id: 'staff-portal',
                  label: t.staffPortal,
                  onSelect: () => onNavigate('/admin'),
                },
              ]}
            />
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1">
        {loading && !hotel ? (
          <div className="mx-auto max-w-6xl space-y-6 px-6 py-16">
            <Skeleton className="h-12 w-2/3" />
            <Skeleton className="h-64 w-full rounded-xl" />
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              <Skeleton className="h-72 rounded-xl" />
              <Skeleton className="h-72 rounded-xl" />
              <Skeleton className="h-72 rounded-xl" />
            </div>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <PageTransition routeKey={`${locale}:${routeOnly}`}>
              {routeOnly === '/book' ? (
          <BookingFlowPage
            locale={locale}
            roomsCatalog={rooms}
            mode="book"
            onNavigate={go}
            initialSearch={{
              checkInDate: urlSearch.get('checkIn') || undefined,
              checkOutDate: urlSearch.get('checkOut') || undefined,
              adults: Number(urlSearch.get('adults') || 1),
              children: Number(urlSearch.get('children') || 0),
              roomsCount: Number(urlSearch.get('rooms') || 1),
              roomSlug: urlSearch.get('room') || undefined,
            }}
          />
        ) : routeOnly === '/reservations' ? (
          <BookingFlowPage
            locale={locale}
            roomsCatalog={rooms}
            mode="reservations"
            onNavigate={go}
            initialSearch={{
              ref: urlSearch.get('ref') || undefined,
              email: urlSearch.get('email') || undefined,
            }}
          />
        ) : routeOnly === '/rooms' ? (
          <section className="mx-auto max-w-6xl px-6 py-16">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl space-y-2">
                <h1 className="font-display text-3xl font-semibold md:text-4xl">
                  {t.featuredRoomsHeading}
                </h1>
                <p className="text-sm text-stone-600 dark:text-stone-400">{t.featuredRoomsSub}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Tabs
                  activeId={roomFilter}
                  onChange={setRoomFilter}
                  items={[
                    { id: 'all', label: locale === 'ar' ? 'الكل' : 'All', badge: rooms.length },
                    { id: 'balcony', label: locale === 'ar' ? 'بشرفة' : 'Balcony' },
                    { id: 'city_view', label: locale === 'ar' ? 'إطلالة المدينة' : 'City View' },
                    { id: 'family', label: locale === 'ar' ? 'عائلية (٣-٤)' : '3-4 Guests' },
                  ]}
                />
                <div className="w-48">
                  <Select
                    value={roomSort}
                    onChange={setRoomSort}
                    options={[
                      { value: 'featured', label: t.sortFeatured },
                      { value: 'area_desc', label: t.sortAreaDesc },
                      { value: 'guests_desc', label: t.sortGuestsDesc },
                    ]}
                  />
                </div>
              </div>
            </div>

            {filteredRooms.length === 0 ? (
              <EmptyState
                title={locale === 'ar' ? 'لا توجد غرف مطابقة' : 'No matching rooms'}
                description={locale === 'ar' ? 'اختر تصنيفاً آخر لعرض الغرف.' : 'Switch filter tabs to see all room categories.'}
                actionLabel={t.allRooms}
                onAction={() => setRoomFilter('all')}
              />
            ) : (
              <StaggerGrid className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {filteredRooms.map((rm) => (
                  <StaggerItem key={rm.id} hoverLift className="flex min-w-0">
                    {renderRoomCard(rm)}
                  </StaggerItem>
                ))}
              </StaggerGrid>
            )}
          </section>
        ) : routeOnly.startsWith('/rooms/') ? (
          (() => {
            const slug = routeOnly.replace('/rooms/', '');
            const room = rooms.find((r) => r.slug === slug);
            if (!room) {
              return (
                <section className="mx-auto max-w-4xl px-6 py-20">
                  <EmptyState
                    title={locale === 'ar' ? 'الغرفة غير موجودة' : 'Room category not found'}
                    description={locale === 'ar' ? 'عد إلى قائمة الغرف للاطلاع على جميع الخيارات.' : 'Return to the room catalog to explore all 8 categories.'}
                    actionLabel={t.backToRooms}
                    onAction={() => go('/rooms')}
                  />
                </section>
              );
            }
            const related = rooms.filter((r) => r.id !== room.id).slice(0, 3);
            const roomImages = room.images || [];
            const activePhoto = roomImages[activeRoomPhotoIndex] || roomImages[0] || null;
            return (
              <section className="mx-auto max-w-6xl px-6 py-14">
                <Button variant="ghost" size="sm" onClick={() => go('/rooms')} className="mb-6">
                  {locale === 'ar' ? <ArrowRight className="h-3.5 w-3.5" /> : <ArrowLeft className="h-3.5 w-3.5" />}
                  <span>{t.backToRooms}</span>
                </Button>

                <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
                  <div className="space-y-6 lg:col-span-7">
                    <div className="space-y-3">
                      <button
                        type="button"
                        onClick={() => roomImages.length > 0 && setRoomLightboxOpen(true)}
                        className="block w-full text-start"
                      >
                        <ArchitecturalFrame
                          image={activePhoto}
                          title={locale === 'ar' ? room.nameAr : room.nameEn}
                          subtitle={
                            roomImages.length > 1
                              ? `${activeRoomPhotoIndex + 1} / ${roomImages.length} · ${locale === 'ar' ? 'اضغط للتكبير' : 'Click to expand'}`
                              : undefined
                          }
                          locale={locale}
                          aspectClass="aspect-[16/10] rounded-xl"
                        />
                      </button>
                      {roomImages.length > 1 && (
                        <div className="flex gap-2 overflow-x-auto pb-1">
                          {roomImages.map((img, idx) => (
                            <button
                              key={img.assetId || idx}
                              type="button"
                              onClick={() => setActiveRoomPhotoIndex(idx)}
                              className={`relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 transition-all ${
                                activeRoomPhotoIndex === idx
                                  ? 'border-[#8F6235] dark:border-[#C89B68]'
                                  : 'border-transparent opacity-70 hover:opacity-100'
                              }`}
                            >
                              <img
                                src={img.storagePath}
                                alt={locale === 'ar' ? img.altAr : img.altEn}
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="space-y-4">
                      <h1 className="font-display text-3xl font-semibold md:text-4xl">
                        {locale === 'ar' ? room.nameAr : room.nameEn}
                      </h1>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500 dark:text-stone-400">
                        <span className="font-mono-tabular font-semibold text-stone-800 dark:text-stone-200">
                          {room.areaSqm} {t.sqm}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {t.maxGuests}: {room.maxGuests} ({room.maxAdults} {t.adults}
                          {room.maxChildren > 0 ? ` / ${room.maxChildren} ${t.children}` : ''})
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{locale === 'ar' ? room.bedConfigAr : room.bedConfigEn}</span>
                        {room.viewType && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {room.viewType === 'balcony'
                                ? locale === 'ar'
                                  ? 'شرفة خاصة وإطلالة على المدينة'
                                  : 'Private Balcony & City View'
                                : locale === 'ar'
                                  ? 'إطلالة على مدينة القاهرة'
                                  : 'Cairo City View'}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-base leading-relaxed text-stone-700 dark:text-stone-300">
                        {locale === 'ar' ? room.descriptionAr : room.descriptionEn}
                      </p>
                    </div>

                    <div className="border-t border-stone-200 pt-6 dark:border-stone-800">
                      <h2 className="font-display text-xl font-semibold">
                        {locale === 'ar' ? `تجهيزات الغرفة (${room.amenities.length})` : `Room Amenities (${room.amenities.length})`}
                      </h2>
                      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {room.amenities.map((am) => (
                          <div key={am.id} className="flex items-center gap-2 text-sm text-stone-700 dark:text-stone-300">
                            <Check className="h-4 w-4 shrink-0 text-[#8F6235] dark:text-[#C89B68]" />
                            <span>{locale === 'ar' ? am.nameAr : am.nameEn}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    <div className="sticky top-24 rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]">
                      <p className="text-xs text-stone-500">{t.brand}</p>
                      <p className="mt-1 font-display text-2xl font-semibold">
                        {room.baseRate
                          ? `${formatMoney(room.baseRate, room.currency, locale)} / ${t.perNight}`
                          : t.ratePendingOwner}
                      </p>
                      <dl className="mt-4 space-y-2 border-t border-stone-100 pt-4 text-xs text-stone-600 dark:border-stone-800 dark:text-stone-400">
                        <div className="flex justify-between">
                          <dt>{t.checkInTimeLabel}</dt>
                          <dd className="font-mono-tabular font-medium text-stone-900 dark:text-stone-100">
                            {hotel?.checkInTime || '15:00'}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>{t.checkOutTimeLabel}</dt>
                          <dd className="font-mono-tabular font-medium text-stone-900 dark:text-stone-100">
                            {hotel?.checkOutTime || '11:00'}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>{locale === 'ar' ? 'مساحة الغرفة' : 'Room Footprint'}</dt>
                          <dd className="font-mono-tabular font-medium text-stone-900 dark:text-stone-100">
                            {room.areaSqm} {t.sqm}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>{locale === 'ar' ? 'الإشغال الأقصى' : 'Occupancy'}</dt>
                          <dd className="font-medium text-stone-900 dark:text-stone-100">
                            {room.maxAdults} {t.adults}
                            {room.maxChildren > 0 ? ` + ${room.maxChildren} ${t.children}` : ''}
                          </dd>
                        </div>
                      </dl>
                      <Button onClick={() => go(`/book?room=${room.slug}`)} className="mt-6 h-11 w-full">
                        {t.bookNow}
                      </Button>
                      <Button variant="outline" onClick={() => go('/help')} className="mt-2.5 w-full">
                        {t.helpCenterHeading}
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Room Photo Lightbox Dialog */}
                <Dialog
                  open={roomLightboxOpen && Boolean(activePhoto)}
                  onClose={() => setRoomLightboxOpen(false)}
                  size="xl"
                  title={locale === 'ar' ? room.nameAr : room.nameEn}
                >
                  {activePhoto && (
                    <div className="flex flex-col items-center gap-4">
                      <img
                        src={activePhoto.storagePath}
                        alt={locale === 'ar' ? activePhoto.altAr : activePhoto.altEn}
                        className="max-h-[70vh] w-full rounded-lg object-contain"
                      />
                      {roomImages.length > 1 && (
                        <div className="flex items-center gap-3">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setActiveRoomPhotoIndex((prev) => (prev - 1 + roomImages.length) % roomImages.length)
                            }
                          >
                            {locale === 'ar' ? 'السابق' : 'Previous'}
                          </Button>
                          <span className="font-mono-tabular text-xs text-stone-500">
                            {activeRoomPhotoIndex + 1} / {roomImages.length}
                          </span>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setActiveRoomPhotoIndex((prev) => (prev + 1) % roomImages.length)
                            }
                          >
                            {locale === 'ar' ? 'التالي' : 'Next'}
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </Dialog>

                <div className="mt-16 border-t border-stone-200 pt-12 dark:border-stone-800">
                  <h2 className="font-display text-2xl font-semibold">{t.relatedRooms}</h2>
                  <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                    {related.map(renderRoomCard)}
                  </div>
                </div>
              </section>
            );
          })()
        ) : routeOnly === '/facilities' ? (
          <FacilitiesPage
            locale={locale}
            hotel={hotel}
            go={go}
            facilities={facilities}
            gallery={gallery}
            iconMap={FACILITY_ICONS}
          />
        ) : routeOnly === '/gallery' ? (
          <section className="mx-auto max-w-6xl px-6 py-16">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl space-y-2">
                <h1 className="font-display text-3xl font-semibold md:text-4xl">{t.galleryHeading}</h1>
                <p className="text-sm text-stone-600 dark:text-stone-400">{t.gallerySub}</p>
              </div>
              {gallery.length > 0 && (
                <Tabs
                  activeId={galleryCategory}
                  onChange={(cat) => {
                    setGalleryCategory(cat);
                    setGalleryPage(1);
                  }}
                  items={[
                    { id: 'all', label: locale === 'ar' ? 'الكل' : 'All', badge: gallery.length },
                    { id: 'property', label: locale === 'ar' ? 'الفندق واللوبي' : 'Property' },
                    { id: 'room', label: locale === 'ar' ? 'الغرف' : 'Rooms' },
                    { id: 'cairo', label: locale === 'ar' ? 'القاهرة' : 'Cairo' },
                  ]}
                />
              )}
            </div>

            {filteredGallery.length > 0 ? (
              <div className="space-y-8">
                <StaggerGrid className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {pagedGallery.map((asset) => {
                    const globalIdx = gallery.findIndex((g) => g.id === asset.id);
                    return (
                      <StaggerItem key={asset.id} hoverLift>
                        <button
                          type="button"
                          onClick={() => setLightboxIndex(globalIdx >= 0 ? globalIdx : 0)}
                          className="group block w-full overflow-hidden rounded-xl border border-stone-200 text-start dark:border-stone-800"
                        >
                          <ArchitecturalFrame
                            image={asset}
                            title={locale === 'ar' ? asset.altAr : asset.altEn}
                            locale={locale}
                          />
                        </button>
                      </StaggerItem>
                    );
                  })}
                </StaggerGrid>
                <div className="overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#1C1917]">
                  <Pagination
                    page={galleryPage}
                    pageSize={GALLERY_PAGE_SIZE}
                    totalItems={filteredGallery.length}
                    onPageChange={(p) => {
                      setGalleryPage(p);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <ArchitecturalFrame
                  title={t.galleryPlaceholderTitle}
                  subtitle={t.galleryPlaceholderBody}
                  locale={locale}
                  aspectClass="aspect-[16/10] rounded-xl"
                />
                <div className="flex flex-col justify-center rounded-xl border border-stone-200 bg-white p-8 dark:border-stone-800 dark:bg-[#1C1917]">
                  <h2 className="font-display text-2xl font-semibold">{t.galleryPlaceholderTitle}</h2>
                  <p className="mt-3 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                    {t.galleryPlaceholderBody}
                  </p>
                  <div className="mt-6">
                    <Button onClick={() => onNavigate('/admin')}>{t.staffPortal}</Button>
                  </div>
                </div>
              </div>
            )}
          </section>
        ) : routeOnly === '/contact' ? (
          <section className="mx-auto max-w-6xl px-6 py-16">
            <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-5">
                <div className="space-y-2">
                  <p className="text-xs font-medium tracking-wide text-[#8F6235] dark:text-[#C89B68]">
                    {locale === 'ar' ? 'استقبال على مدار ٢٤ ساعة' : '24-HOUR RECEPTION DESK'}
                  </p>
                  <h1 className="font-display text-3xl font-semibold md:text-4xl">{t.contactHeading}</h1>
                </div>
                <div className="space-y-4 rounded-xl border border-stone-200 bg-white p-6 text-sm dark:border-stone-800 dark:bg-[#1C1917]">
                  <div className="flex items-start gap-3">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#8F6235] dark:text-[#C89B68]" />
                    <span>{hotel ? (locale === 'ar' ? hotel.addressAr : hotel.addressEn) : ''}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Phone className="h-4 w-4 shrink-0 text-[#8F6235] dark:text-[#C89B68]" />
                    <span className="font-mono-tabular">{hotel?.phonePrimary}</span>
                  </div>
                  {hotel?.phoneSecondary && (
                    <div className="flex items-center gap-3">
                      <Phone className="h-4 w-4 shrink-0 text-[#8F6235] dark:text-[#C89B68]" />
                      <span className="font-mono-tabular">{hotel.phoneSecondary}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-3 border-t border-stone-100 pt-4 text-xs text-stone-500 dark:border-stone-800">
                    <Clock className="h-4 w-4 shrink-0" />
                    <span>
                      {t.checkInTimeLabel} {hotel?.checkInTime} · {t.checkOutTimeLabel} {hotel?.checkOutTime}
                    </span>
                  </div>
                </div>
                <div className="overflow-hidden rounded-xl border border-stone-200 dark:border-stone-800">
                  <iframe
                    title="New Midtown Cairo Contact Map"
                    src="https://www.openstreetmap.org/export/embed.html?bbox=31.236%2C30.043%2C31.249%2C30.052&layer=mapnik&marker=30.04743%2C31.24295"
                    className="h-52 w-full border-0 grayscale-[20%] dark:invert-[90%] dark:hue-rotate-180"
                    loading="lazy"
                  />
                </div>
              </div>

              <div className="lg:col-span-7">
                <form
                  onSubmit={handleContactSubmit}
                  className="space-y-4 rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]"
                >
                  {contactSent && <Alert tone="success">{t.messageSent}</Alert>}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label={t.fullName}>
                      <Input
                        type="text"
                        required
                        value={contactForm.fullName}
                        onChange={(e) => setContactForm({ ...contactForm, fullName: e.target.value })}
                      />
                    </Field>
                    <Field label={t.email}>
                      <Input
                        type="email"
                        required
                        value={contactForm.email}
                        onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                      />
                    </Field>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label={locale === 'ar' ? 'نوع الاستفسار' : 'Inquiry Topic'}>
                      <Select
                        value={contactTopic}
                        onChange={setContactTopic}
                        options={[
                          { value: 'general', label: locale === 'ar' ? 'استفسار عام' : 'General Inquiry' },
                          { value: 'availability', label: locale === 'ar' ? 'توافر الغرف والأسعار' : 'Room Availability & Rates' },
                          { value: 'airport', label: locale === 'ar' ? 'توصيل المطار' : 'Cairo Airport Transfer' },
                          { value: 'tours', label: locale === 'ar' ? 'جولات القاهرة والأهرامات' : 'Cairo Tours & Sightseeing' },
                          { value: 'group', label: locale === 'ar' ? 'إقامة طويلة أو مجموعات' : 'Long Stay or Group Request' },
                        ]}
                      />
                    </Field>
                    <Field label={`${t.phone} (${locale === 'ar' ? 'اختياري' : 'optional'})`}>
                      <Input
                        type="tel"
                        value={contactForm.phone}
                        onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                      />
                    </Field>
                  </div>
                  <Field label={locale === 'ar' ? 'الموضوع' : 'Subject'}>
                    <Input
                      type="text"
                      required
                      value={contactForm.subject}
                      onChange={(e) => setContactForm({ ...contactForm, subject: e.target.value })}
                    />
                  </Field>
                  <Field label={locale === 'ar' ? 'الرسالة' : 'Message'}>
                    <Textarea
                      rows={4}
                      required
                      value={contactForm.message}
                      onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                    />
                  </Field>
                  <Button type="submit">{t.sendMessage}</Button>
                </form>
              </div>
            </div>
          </section>
        ) : routeOnly === '/help' || routeOnly === '/faq' ? (
          <HelpCenterPage locale={locale} hotel={hotel} go={go} faqs={faqs} />
        ) : routeOnly === '/location' ? (
          <LocationPage locale={locale} hotel={hotel} go={go} />
        ) : routeOnly === '/experiences' ? (
          <ExperiencesPage locale={locale} hotel={hotel} go={go} gallery={gallery} />
        ) : routeOnly === '/about' ? (
          <AboutPage
            locale={locale}
            hotel={hotel}
            go={go}
            page={getPage('about')}
            gallery={gallery}
          />
        ) : routeOnly === '/reviews' ? (
          <ReviewsPage
            locale={locale}
            hotel={hotel}
            go={go}
            reviews={reviews}
            reviewForm={reviewForm}
            setReviewForm={setReviewForm}
            reviewSent={reviewSent}
            onSubmitReview={handleReviewSubmit}
          />
        ) : ['/privacy', '/terms', '/cancellation'].includes(routeOnly) ? (
          <PolicyPage
            locale={locale}
            hotel={hotel}
            go={go}
            slug={routeOnly.replace('/', '')}
            page={getPage(routeOnly.replace('/', ''))}
          />
        ) : (
          /* HOMEPAGE */
          <>
            <section className="border-b border-stone-200/80 dark:border-stone-800/80">
              <div className="mx-auto max-w-6xl px-6 py-12 md:py-16">
                <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45 }}
                    className="flex flex-col justify-center space-y-5 lg:col-span-7"
                  >
                    <p className="text-xs font-medium tracking-wide text-[#8F6235] dark:text-[#C89B68]">
                      {t.heroKicker}
                    </p>
                    <h1
                      style={{ textWrap: 'balance' }}
                      className="font-display text-4xl font-semibold leading-[1.15] text-stone-900 dark:text-stone-100 md:text-5xl"
                    >
                      {t.heroHeadline}
                    </h1>
                    <p className="max-w-xl text-base leading-relaxed text-stone-600 dark:text-stone-400">
                      {homeContent ? (locale === 'ar' ? homeContent.bodyAr : homeContent.bodyEn) : t.heroSubcopy}
                    </p>
                    <div className="flex flex-wrap items-center gap-6 pt-2 text-xs text-stone-500 dark:text-stone-400">
                      <Tooltip content={locale === 'ar' ? 'استقبال ٢٤ ساعة متاح لتسليم الأمتعة' : '24-hour front desk supports luggage storage'}>
                        <span>
                          {t.checkInTimeLabel}:{' '}
                          <strong className="font-mono-tabular text-stone-800 dark:text-stone-200">
                            {hotel?.checkInTime || '15:00'}
                          </strong>
                        </span>
                      </Tooltip>
                      <span aria-hidden="true">·</span>
                      <span>
                        {t.checkOutTimeLabel}:{' '}
                        <strong className="font-mono-tabular text-stone-800 dark:text-stone-200">
                          {hotel?.checkOutTime || '11:00'}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{locale === 'ar' ? hotel?.categoryAr : hotel?.categoryEn}</span>
                    </div>
                  </motion.div>

                  <div className="lg:col-span-5">
                    <ArchitecturalFrame
                      image={heroAsset}
                      title={locale === 'ar' ? 'نيو ميدتاون · وسط القاهرة' : 'New Midtown Cairo'}
                      subtitle={
                        locale === 'ar'
                          ? '٨ شارع جواد حسني، الطابق الرابع — استقبال على مدار ٢٤ ساعة'
                          : '8 Gawad Housny, 4th Floor — 24-Hour Front Desk'
                      }
                      locale={locale}
                      aspectClass="aspect-[4/3] lg:h-full rounded-xl"
                    />
                  </div>
                </div>

                <div className="mt-10">
                  <BookingWidget
                    locale={locale}
                    onSearch={(params) => {
                      const q = new URLSearchParams({
                        checkIn: params.checkInDate,
                        checkOut: params.checkOutDate,
                        adults: String(params.adults),
                        children: String(params.children),
                        rooms: String(params.roomsCount),
                      });
                      go(`/book?${q.toString()}`);
                    }}
                  />
                </div>
              </div>
            </section>

            {/* Featured Rooms */}
            <section className="mx-auto max-w-6xl px-6 py-16">
              <EditorialReveal className="mb-10 flex flex-wrap items-end justify-between gap-4">
                <div className="max-w-xl space-y-2">
                  <h2 className="font-display text-3xl font-semibold text-stone-900 dark:text-stone-100">
                    {t.featuredRoomsHeading}
                  </h2>
                  <p className="text-sm text-stone-600 dark:text-stone-400">{t.featuredRoomsSub}</p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => go('/rooms')}>
                  {t.allRooms} ({rooms.length})
                </Button>
              </EditorialReveal>
              <StaggerGrid className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
                {rooms.slice(0, 4).map((rm) => (
                  <StaggerItem key={rm.id} hoverLift className="flex min-w-0">
                    {renderRoomCard(rm)}
                  </StaggerItem>
                ))}
              </StaggerGrid>
            </section>

            {/* Facilities */}
            <section className="border-y border-stone-200/80 bg-[#F2EFE9]/60 py-16 dark:border-stone-800/80 dark:bg-[#171411]">
              <div className="mx-auto max-w-6xl px-6">
                <EditorialReveal className="mb-10 max-w-xl space-y-2">
                  <h2 className="font-display text-3xl font-semibold text-stone-900 dark:text-stone-100">
                    {t.facilitiesHeading}
                  </h2>
                  <p className="text-sm text-stone-600 dark:text-stone-400">{t.facilitiesSub}</p>
                </EditorialReveal>
                <StaggerGrid className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                  {facilities.map((f) => {
                    const Icon = FACILITY_ICONS[f.iconName] || Building2;
                    return (
                      <StaggerItem
                        key={f.id}
                        hoverLift
                        className="rounded-xl border border-stone-200/80 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1917]"
                      >
                        <Icon className="h-5 w-5 text-[#8F6235] dark:text-[#C89B68]" />
                        <h3 className="mt-3 text-sm font-semibold text-stone-900 dark:text-stone-100">
                          {locale === 'ar' ? f.nameAr : f.nameEn}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                          {locale === 'ar' ? f.descriptionAr : f.descriptionEn}
                        </p>
                      </StaggerItem>
                    );
                  })}
                </StaggerGrid>
              </div>
            </section>

            {/* Location & Landmarks */}
            <section className="mx-auto max-w-6xl px-6 py-16">
              <EditorialReveal className="grid grid-cols-1 gap-10 lg:grid-cols-12">
                <div className="flex flex-col justify-center space-y-4 lg:col-span-5">
                  <h2 className="font-display text-3xl font-semibold text-stone-900 dark:text-stone-100">
                    {t.locationHeading}
                  </h2>
                  <p className="text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                    {t.locationSub}
                  </p>
                  <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-5 text-sm dark:border-stone-800 dark:bg-[#1C1917]">
                    <p className="font-medium text-stone-900 dark:text-stone-100">
                      {hotel ? (locale === 'ar' ? hotel.addressAr : hotel.addressEn) : ''}
                    </p>
                    <p className="font-mono-tabular text-xs text-stone-500">
                      {hotel?.phonePrimary} {hotel?.phoneSecondary ? `· ${hotel.phoneSecondary}` : ''}
                    </p>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-stone-100 pt-3 text-xs text-stone-600 dark:border-stone-800 dark:text-stone-400">
                      <span>{locale === 'ar' ? 'ميدان التحرير' : 'Tahrir Square'} · <strong className="font-mono-tabular">1.1 km</strong></span>
                      <span>{locale === 'ar' ? 'المتحف المصري' : 'Egyptian Museum'} · <strong className="font-mono-tabular">1.2 km</strong></span>
                      <span>{locale === 'ar' ? 'الجامع الأزهر' : 'Al-Azhar Mosque'} · <strong className="font-mono-tabular">2.3 km</strong></span>
                      <span>{locale === 'ar' ? 'مسجد الحسين' : 'El Hussien Mosque'} · <strong className="font-mono-tabular">2.4 km</strong></span>
                      <span>{locale === 'ar' ? 'برج القاهرة' : 'Cairo Tower'} · <strong className="font-mono-tabular">2.7 km</strong></span>
                      <span>{locale === 'ar' ? 'مطار القاهرة' : 'Cairo Airport'} · <strong className="font-mono-tabular">16 km</strong></span>
                    </div>
                    <div className="flex flex-wrap gap-3 pt-1">
                      <Button variant="ghost" size="sm" onClick={() => go('/location')} className="px-0">
                        {t.experiencesHeading} →
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => go('/gallery')} className="px-0">
                        {t.navGallery} ({gallery.length}) →
                      </Button>
                    </div>
                  </div>
                </div>
                <div className="overflow-hidden rounded-xl border border-stone-200 dark:border-stone-800 lg:col-span-7">
                  <iframe
                    title="New Midtown Cairo Map"
                    src="https://www.openstreetmap.org/export/embed.html?bbox=31.236%2C30.043%2C31.249%2C30.052&layer=mapnik&marker=30.04743%2C31.24295"
                    className="h-80 w-full border-0 grayscale-[20%] dark:invert-[90%] dark:hue-rotate-180"
                    loading="lazy"
                  />
                </div>
              </EditorialReveal>
            </section>

            {/* Guest Reviews */}
            <section className="border-t border-stone-200/80 py-16 dark:border-stone-800/80">
              <EditorialReveal className="mx-auto max-w-6xl px-6">
                <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <h2 className="font-display text-3xl font-semibold text-stone-900 dark:text-stone-100">
                      {t.reviewsHeading}
                    </h2>
                    <p className="text-sm text-stone-600 dark:text-stone-400">{t.reviewsSub}</p>

                    {reviews.length === 0 ? (
                      <Alert tone="info">{t.noReviewsYet}</Alert>
                    ) : (
                      <div className="space-y-4">
                        {(showAllReviews ? reviews : reviews.slice(0, 4)).map((rev) => (
                          <div
                            key={rev.id}
                            className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1917]"
                          >
                            <div className="flex items-center justify-between text-xs text-stone-500">
                              <span className="font-semibold text-stone-900 dark:text-stone-100">
                                {rev.guestName}
                                {rev.stayDate ? (
                                  <span className="font-mono-tabular ms-2 font-normal text-stone-400">
                                    {rev.stayDate}
                                  </span>
                                ) : null}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[#8F6235] dark:text-[#C89B68]">
                                <Star className="h-3.5 w-3.5 fill-current" />
                                <span className="font-mono-tabular">{rev.rating}/5</span>
                              </span>
                            </div>
                            <p className="mt-2 text-sm leading-relaxed text-stone-700 dark:text-stone-300">
                              {locale === 'ar' ? rev.commentAr || rev.commentEn : rev.commentEn || rev.commentAr}
                            </p>
                          </div>
                        ))}
                        {reviews.length > 4 && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setShowAllReviews((v) => !v)}
                          >
                            {showAllReviews
                              ? locale === 'ar'
                                ? 'عرض مراجعات أقل'
                                : 'Show fewer reviews'
                              : locale === 'ar'
                                ? `عرض جميع التقييمات (${reviews.length})`
                                : `View all ${reviews.length} guest reviews`}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-5">
                    <form
                      onSubmit={handleReviewSubmit}
                      className="space-y-4 rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]"
                    >
                      <h3 className="font-display text-lg font-semibold">{t.submitReview}</h3>
                      {reviewSent && (
                        <Alert tone="success">
                          {locale === 'ar'
                            ? 'تم استلام تقييمك وبانتظار مراجعة الإدارة.'
                            : 'Thank you. Your direct review has been queued for hotel verification.'}
                        </Alert>
                      )}
                      <Field label={t.fullName}>
                        <Input
                          type="text"
                          required
                          value={reviewForm.guestName}
                          onChange={(e) => setReviewForm({ ...reviewForm, guestName: e.target.value })}
                        />
                      </Field>
                      <Field label={locale === 'ar' ? 'التقييم' : 'Rating'}>
                        <Select
                          value={reviewForm.rating}
                          onChange={(v) => setReviewForm({ ...reviewForm, rating: v })}
                          options={[5, 4, 3, 2, 1].map((n) => ({
                            value: String(n),
                            label: `${n} / 5`,
                          }))}
                        />
                      </Field>
                      <Field label={locale === 'ar' ? 'تعليقك' : 'Your Review'}>
                        <Textarea
                          rows={3}
                          required
                          placeholder={locale === 'ar' ? 'اكتب تجربتك...' : 'Share details of your stay...'}
                          value={reviewForm.comment}
                          onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                        />
                      </Field>
                      <Button type="submit" size="sm">
                        {t.submitReview}
                      </Button>
                    </form>
                  </div>
                </div>
              </EditorialReveal>
            </section>
          </>
        )}
            </PageTransition>
          </AnimatePresence>
        )}
      </main>

      {/* Reusable Dialog for Gallery Lightbox */}
      <Dialog
        open={lightboxIndex !== null && Boolean(gallery[lightboxIndex])}
        onClose={() => setLightboxIndex(null)}
        size="xl"
        title={
          lightboxIndex !== null && gallery[lightboxIndex]
            ? locale === 'ar'
              ? gallery[lightboxIndex].altAr
              : gallery[lightboxIndex].altEn
            : undefined
        }
      >
        {lightboxIndex !== null && gallery[lightboxIndex] && (
          <div className="flex flex-col items-center gap-4">
            <img
              src={gallery[lightboxIndex].storagePath}
              alt={locale === 'ar' ? gallery[lightboxIndex].altAr : gallery[lightboxIndex].altEn}
              referrerPolicy="no-referrer"
              className="max-h-[70vh] w-full rounded-lg object-contain"
            />
            {gallery.length > 1 && (
              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setLightboxIndex((prev) =>
                      prev !== null ? (prev - 1 + gallery.length) % gallery.length : null,
                    )
                  }
                >
                  Previous
                </Button>
                <span className="font-mono-tabular text-xs text-stone-500">
                  {lightboxIndex + 1} / {gallery.length}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setLightboxIndex((prev) => (prev !== null ? (prev + 1) % gallery.length : null))
                  }
                >
                  Next
                </Button>
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-stone-200 bg-[#F2EFE9] py-12 text-sm dark:border-stone-800 dark:bg-[#171411]">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-6 md:grid-cols-4">
          <div className="space-y-2 md:col-span-2">
            <p className="font-display text-xl font-semibold text-stone-900 dark:text-stone-100">
              {t.brand}
            </p>
            <p className="text-xs text-stone-600 dark:text-stone-400">
              {hotel ? (locale === 'ar' ? hotel.addressAr : hotel.addressEn) : ''}
            </p>
            <p className="font-mono-tabular text-xs text-stone-600 dark:text-stone-400">
              {hotel?.phonePrimary} {hotel?.phoneSecondary ? `· ${hotel.phoneSecondary}` : ''}
            </p>
          </div>
          <div className="flex flex-col gap-2 text-xs text-stone-600 dark:text-stone-400">
            <button type="button" onClick={() => go('/rooms')} className="text-start hover:underline">
              {t.navRooms}
            </button>
            <button type="button" onClick={() => go('/facilities')} className="text-start hover:underline">
              {t.navFacilities}
            </button>
            <button type="button" onClick={() => go('/location')} className="text-start hover:underline">
              {t.locationHeading}
            </button>
            <button type="button" onClick={() => go('/experiences')} className="text-start hover:underline">
              {t.experiencesHeading}
            </button>
            <button type="button" onClick={() => go('/reviews')} className="text-start hover:underline">
              {t.navReviews}
            </button>
          </div>
          <div className="flex flex-col gap-2 text-xs text-stone-600 dark:text-stone-400">
            <button type="button" onClick={() => go('/help')} className="text-start hover:underline">
              {t.helpCenterHeading}
            </button>
            <button type="button" onClick={() => go('/reservations')} className="text-start hover:underline">
              {t.manageBooking}
            </button>
            <button type="button" onClick={() => go('/privacy')} className="text-start hover:underline">
              {t.privacyPolicy}
            </button>
            <button type="button" onClick={() => go('/terms')} className="text-start hover:underline">
              {t.termsConditions}
            </button>
            <button type="button" onClick={() => go('/cancellation')} className="text-start hover:underline">
              {t.cancellationPolicy}
            </button>
            <button type="button" onClick={openPreferences} className="text-start hover:underline">
              {locale === 'ar' ? 'تفضيلات الكوكيز' : 'Cookie Preferences'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className="text-start font-semibold text-[#8F6235] hover:underline dark:text-[#C89B68]"
            >
              {t.staffPortal}
            </button>
          </div>
        </div>
        <div className="mx-auto mt-8 flex max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-stone-200/80 px-6 pt-6 text-xs text-stone-500 dark:border-stone-800">
          <span>
            © {new Date().getFullYear()} {t.brand}
          </span>
          <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" className="hover:underline">
            API OpenAPI Spec
          </a>
        </div>
      </footer>
    </div>
  );
}
