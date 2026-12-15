import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  FileText,
  HelpCircle,
  Landmark,
  Luggage,
  MapPin,
  Phone,
  Plane,
  Search,
  ShieldCheck,
  Star,
  Train,
} from 'lucide-react';
import type {
  ContentPageItem,
  FacilityItem,
  FaqItem,
  HotelInfo,
  Locale,
  MediaAssetItem,
  ReviewItem,
} from '../../shared/types';
import { formatNumberLocale, UI_COPY } from '../../shared/i18n';
import { ArchitecturalFrame } from '../../components/ArchitecturalFrame';
import {
  EditorialReveal,
  StaggerGrid,
  StaggerItem,
} from '../../components/MotionPrimitives';
import {
  Accordion,
  Alert,
  Button,
  EmptyState,
  Field,
  Input,
  Select,
  Tabs,
  Textarea,
  useToast,
} from '../../components/ui';

interface SharedPageProps {
  locale: Locale;
  hotel: HotelInfo | null;
  go: (subPath: string) => void;
}

const VERIFIED_DISTANCES = [
  {
    nameEn: 'Tahrir Square',
    nameAr: 'ميدان التحرير',
    dist: '1.1 km',
    noteEn: '12 min walk · Heart of Downtown Cairo',
    noteAr: '١٢ دقيقة سيراً · قلب وسط البلد',
  },
  {
    nameEn: 'The Egyptian Museum',
    nameAr: 'المتحف المصري بالتحرير',
    dist: '1.2 km',
    noteEn: '14 min walk · World-renowned antiquities collection',
    noteAr: '١٤ دقيقة سيراً · مقتنيات الحضارة الفرعونية',
  },
  {
    nameEn: 'Al-Azhar Mosque',
    nameAr: 'الجامع الأزهر الشريف',
    dist: '2.3 km',
    noteEn: '10 min drive · Historic Islamic Cairo gateway',
    noteAr: '١٠ دقائق بالسيارة · بوابة القاهرة التاريخية',
  },
  {
    nameEn: 'El Hussien Mosque',
    nameAr: 'مسجد الإمام الحسين',
    dist: '2.4 km',
    noteEn: '11 min drive · Adjacent to Khan El Khalili Bazaar',
    noteAr: '١١ دقيقة بالسيارة · بجوار سوق خان الخليلي',
  },
  {
    nameEn: 'Cairo Tower (Zamalek)',
    nameAr: 'برج القاهرة (الزمالك)',
    dist: '2.7 km',
    noteEn: '10 min drive · 360° Nile & Cairo skyline',
    noteAr: '١٠ دقائق بالسيارة · إطلالة بانورامية على النيل',
  },
  {
    nameEn: 'Mosque of Ibn Tulun',
    nameAr: 'مسجد أحمد بن طولون',
    dist: '3.1 km',
    noteEn: '12 min drive · Oldest intact mosque in Cairo',
    noteAr: '١٢ دقيقة بالسيارة · أحد أقدم المساجد التاريخية',
  },
  {
    nameEn: 'Cairo International Airport (CAI)',
    nameAr: 'مطار القاهرة الدولي',
    dist: '16 km',
    noteEn: '30–40 min drive · 24h private transfer on request',
    noteAr: '٣٠–٤٠ دقيقة · توصيل خاص عند الطلب على مدار الساعة',
  },
];

const CAIRO_EXPERIENCES = [
  {
    id: 'pyramids',
    category: 'ancient',
    titleEn: 'Pyramids of Giza & The Great Sphinx',
    titleAr: 'أهرامات الجيزة وأبو الهول العظيم',
    badgeEn: 'Ancient Wonder',
    badgeAr: 'آثار فرعونية',
    distEn: '~35 min drive from Downtown',
    distAr: 'حوالي ٣٥ دقيقة بالسيارة',
    descEn:
      'Stand before the Great Pyramid of Khufu, Khafre, and Menkaure alongside the Great Sphinx. Our 24-hour desk helps coordinate reliable morning or sunset departures.',
    descAr:
      'زيارة هرم خوفو وخفرع ومنكاورع وتمثال أبو الهول العظيم، مع إمكانية تنسيق رحلات صباحية أو عند الغروب عبر مكتب الاستقبال.',
  },
  {
    id: 'museum',
    category: 'ancient',
    titleEn: 'The Egyptian Museum (Tahrir Square)',
    titleAr: 'المتحف المصري بميدان التحرير',
    badgeEn: 'Walking Distance',
    badgeAr: 'على بُعد ١٫٢ كم',
    distEn: '1.2 km · 14 min walk',
    distAr: '١٫٢ كم · ١٤ دقيقة سيراً',
    descEn:
      'Located just minutes on foot from 8 Gawad Housny, housing an extraordinary collection of Pharaonic statues, royal reliefs, and ancient Egyptian artifacts.',
    descAr:
      'يقع على بُعد دقائق سيراً من ٨ شارع جواد حسني، ويضم مجموعة استثنائية من التماثيل الملكية والقطع الأثرية الفرعونية.',
  },
  {
    id: 'islamic-cairo',
    category: 'historic',
    titleEn: 'Islamic Cairo & Al-Muizz Street',
    titleAr: 'القاهرة الإسلامية وشارع المعز',
    badgeEn: 'Historic Cairo',
    badgeAr: 'القاهرة التاريخية',
    distEn: '2.3 km · 10 min drive',
    distAr: '٢٫٣ كم · ١٠ دقائق بالسيارة',
    descEn:
      'Explore centuries of Mamluk and Fatimid architecture along Al-Muizz Li-Din Allah Street, Al-Azhar Mosque, and the surrounding historic Madrasas.',
    descAr:
      'استكشف روائع العمارة المملوكية والفاطمية في شارع المعز لدين الله الفاطمي والجامع الأزهر والمدارس الأثرية المحيطة.',
  },
  {
    id: 'citadel',
    category: 'historic',
    titleEn: 'Citadel of Saladin & Mosque of Muhammad Ali',
    titleAr: 'قلعة صلاح الدين ومسجد محمد علي',
    badgeEn: 'Historic Cairo',
    badgeAr: 'القاهرة التاريخية',
    distEn: '4.2 km · 15 min drive',
    distAr: '٤٫٢ كم · ١٥ دقيقة بالسيارة',
    descEn:
      'Perched atop the Mokattam Hills overlooking Cairo, offering sweeping terraces and the Ottoman domes of the Alabaster Mosque.',
    descAr:
      'تتربع فوق تلال المقطم بإطلالة شاملة على أفق القاهرة وقباب مسجد المرمر العثمانية.',
  },
  {
    id: 'coptic-cairo',
    category: 'historic',
    titleEn: 'Coptic Cairo & The Hanging Church',
    titleAr: 'مجمع الأديان والكنيسة المعلقة',
    badgeEn: 'Historic Cairo',
    badgeAr: 'التراث القبطي',
    distEn: '5.5 km · Direct Metro Line 1',
    distAr: '٥٫٥ كم · وصول مباشر بالمترو',
    descEn:
      'Walk peaceful stone alleyways to visit the Hanging Church (Al-Muallaqa), Saints Sergius and Bacchus Church, and the Coptic Museum.',
    descAr:
      'جولة في الأزقة الحجرية الهادئة لزيارة الكنيسة المعلقة وكنيسة أبي سرجة والمتحف القبطي.',
  },
  {
    id: 'nile-cruise',
    category: 'leisure',
    titleEn: 'Nile River Felucca & Evening Cruise',
    titleAr: 'رحلة نيلية بالفلوكة أو عشاء نهري',
    badgeEn: 'Nile & Leisure',
    badgeAr: 'النيل والاستجمام',
    distEn: '1.3 km · Corniche El Nil',
    distAr: '١٫٣ كم · كورنيش النيل',
    descEn:
      'Sail across the Nile at sunset aboard a traditional wooden felucca or enjoy an illuminated evening boat cruise minutes from Downtown.',
    descAr:
      'أبحر على مياه النيل وقت الغروب على متن فلوكة شراعية تقليدية أو استمتع برحلة مسائية على بُعد دقائق من الفندق.',
  },
  {
    id: 'khan-el-khalili',
    category: 'historic',
    titleEn: 'Khan El Khalili Open-Air Bazaar',
    titleAr: 'سوق خان الخليلي التاريخي',
    badgeEn: 'Historic Market',
    badgeAr: 'أسواق تقليدية',
    distEn: '2.4 km · 11 min drive',
    distAr: '٢٫٤ كم · ١١ دقيقة بالسيارة',
    descEn:
      'Wander Cairo’s centuries-old souk filled with brass lanterns, spices, hand-inlaid woodcraft, silverwork, and classic downtown tea houses.',
    descAr:
      'تجوّل في أعرق أسواق القاهرة المليئة بالفوانيس النحاسية والتوابل والمشغولات اليدوية والمقاهي التراثية.',
  },
  {
    id: 'sound-light',
    category: 'ancient',
    titleEn: 'Pyramids Sound & Light Evening Show',
    titleAr: 'عرض الصوت والضوء بالأهرامات',
    badgeEn: 'Ancient Wonder',
    badgeAr: 'عرض مسائي',
    distEn: 'Giza Plateau · Evening departure',
    distAr: 'هضبة الجيزة · جولة مسائية',
    descEn:
      'Witness the illuminated Sphinx and Giza Pyramids narrate the story of ancient Egypt beneath the night sky.',
    descAr:
      'شاهد إضاءة أبو الهول والأهرامات ليلاً في سرد تاريخي لحضارة مصر القديمة.',
  },
  {
    id: 'al-azhar-park',
    category: 'leisure',
    titleEn: 'Al-Azhar Park Terraces & Gardens',
    titleAr: 'حديقة الأزهر وإطلالة القلعة',
    badgeEn: 'Nile & Leisure',
    badgeAr: 'حدائق ومتنزهات',
    distEn: '3.2 km · 12 min drive',
    distAr: '٣٫٢ كم · ١٢ دقيقة بالسيارة',
    descEn:
      'Lush hillside gardens offering elevated sunset views toward Historic Cairo’s minarets and Saladin’s Citadel.',
    descAr:
      'حدائق خضراء مرتفعة تتيح إطلالة غروب ساحرة على مآذن القاهرة التاريخية وقلعة صلاح الدين.',
  },
  {
    id: 'cuisine',
    category: 'leisure',
    titleEn: 'Downtown Cairo & Traditional Egyptian Cuisine',
    titleAr: 'أشهر مطاعم وسط البلد والمطبخ المصري',
    badgeEn: 'Dining Nearby',
    badgeAr: 'المطبخ المصري',
    distEn: 'Surrounding Gawad Housny & Talaat Harb',
    distAr: 'حول جواد حسني وطلعت حرب',
    descEn:
      'Step outside the building onto Belle Époque boulevards for authentic koshari, freshly baked baladi bread, taameya, and coffeehouses.',
    descAr:
      'على بُعد خطوات من مدخل الفندق في شوارع وسط البلد التراثية للاستمتاع بالكشري والفلافل والخبز البلدي والمقاهي العريقة.',
  },
];

/* ─────────────────────────────────────────────────────────────────────────── *
 * 1. HELP & GUEST SUPPORT CENTER (/help & /faq)
 * ─────────────────────────────────────────────────────────────────────────── */
export function HelpCenterPage({
  locale,
  hotel,
  go,
  faqs,
}: SharedPageProps & { faqs: FaqItem[] }) {
  const t = UI_COPY[locale];
  const { notify } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCat, setSelectedCat] = useState('all');
  const [quickRef, setQuickRef] = useState('');
  const [quickEmail, setQuickEmail] = useState('');

  const categories = useMemo(() => {
    const map = new Map<string, { en: string; ar: string }>();
    for (const f of faqs) {
      if (!map.has(f.categoryEn)) {
        map.set(f.categoryEn, { en: f.categoryEn, ar: f.categoryAr });
      }
    }
    return Array.from(map.values());
  }, [faqs]);

  const filteredFaqs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return faqs.filter((f) => {
      const catMatch = selectedCat === 'all' || f.categoryEn === selectedCat;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        f.questionEn.toLowerCase().includes(q) ||
        f.questionAr.toLowerCase().includes(q) ||
        f.answerEn.toLowerCase().includes(q) ||
        f.answerAr.toLowerCase().includes(q)
      );
    });
  }, [faqs, searchQuery, selectedCat]);

  const handleQuickLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const qs = new URLSearchParams();
    if (quickRef.trim()) qs.set('ref', quickRef.trim().toUpperCase());
    if (quickEmail.trim()) qs.set('email', quickEmail.trim());
    go(`/reservations${qs.toString() ? `?${qs.toString()}` : ''}`);
  };

  const copyAddress = () => {
    const text = hotel ? (locale === 'ar' ? hotel.addressAr : hotel.addressEn) : '8 Gawad Housny, 4th Floor, Cairo';
    void navigator.clipboard?.writeText(text);
    notify({
      tone: 'success',
      title: locale === 'ar' ? 'تم نسخ العنوان' : 'Address Copied',
      description: text,
    });
  };

  return (
    <section className="mx-auto max-w-6xl px-6 py-14">
      {/* Header & Instant Search */}
      <div className="rounded-xl border border-stone-200 bg-white p-8 dark:border-stone-800 dark:bg-[#1C1917]">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-medium tracking-wide text-[#8F6235] dark:text-[#C89B68]">
            {locale === 'ar' ? 'دعم الضيوف على مدار ٢٤ ساعة' : '24-HOUR GUEST ASSISTANCE'}
          </p>
          <h1 className="font-display text-3xl font-semibold md:text-4xl">{t.helpCenterHeading}</h1>
          <p className="text-sm leading-relaxed text-stone-600 dark:text-stone-400">{t.helpCenterSub}</p>
        </div>

        <div className="mt-6 max-w-xl">
          <div className="relative">
            <Search className="pointer-events-none absolute start-3.5 top-3.5 h-4 w-4 text-stone-400" />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                locale === 'ar'
                  ? 'ابحث في الأسئلة الشائعة (مثال: توصيل المطار، الوصول المبكر، الإفطار...)'
                  : 'Search help topics (e.g., airport shuttle, check-in time, luggage, cancellation)...'
              }
              className="h-11 ps-10"
            />
          </div>
        </div>
      </div>

      {/* 4 Hospitality Topic Cards */}
      <StaggerGrid className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StaggerItem hoverLift className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1917]">
          <div>
            <Clock className="h-5 w-5 text-[#8F6235] dark:text-[#C89B68]" />
            <h2 className="mt-3 font-display text-lg font-semibold">
              {locale === 'ar' ? 'تسجيل الوصول والمغادرة' : 'Check-in & Check-out'}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
              {locale === 'ar'
                ? `تسجيل الوصول من ${hotel?.checkInTime || '15:00'} والمغادرة حتى ${hotel?.checkOutTime || '11:00'}. مكتب الاستقبال يعمل ٢٤ ساعة لتسجيل الوصول المتأخر.`
                : `Check-in begins at ${hotel?.checkInTime || '15:00'} and check-out is until ${hotel?.checkOutTime || '11:00'}. 24-hour front desk supports late arrivals.`}
            </p>
          </div>
          <p className="font-mono-tabular mt-4 text-xs font-medium text-stone-800 dark:text-stone-200">
            {hotel?.checkInTime || '15:00'} · {hotel?.checkOutTime || '11:00'}
          </p>
        </StaggerItem>

        <StaggerItem hoverLift className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1917]">
          <div>
            <Luggage className="h-5 w-5 text-[#8F6235] dark:text-[#C89B68]" />
            <h2 className="mt-3 font-display text-lg font-semibold">
              {locale === 'ar' ? 'حفظ الأمتعة والجولات' : 'Luggage & Day Tours'}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
              {locale === 'ar'
                ? 'يتوفر حفظ مجاني للأمتعة عند الوصول المبكر أو بعد المغادرة، مع المساعدة في تنسيق رحلات القاهرة والأهرامات.'
                : 'Complimentary luggage storage is available before check-in or after check-out, plus tour desk assistance.'}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => go('/experiences')} className="mt-3 w-fit px-0">
            {t.experiencesHeading} →
          </Button>
        </StaggerItem>

        <StaggerItem hoverLift className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1917]">
          <div>
            <Plane className="h-5 w-5 text-[#8F6235] dark:text-[#C89B68]" />
            <h2 className="mt-3 font-display text-lg font-semibold">
              {locale === 'ar' ? 'توصيل مطار القاهرة' : 'Cairo Airport Shuttle'}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
              {locale === 'ar'
                ? 'يبعد مطار القاهرة الدولي ١٦ كم عن الفندق. يمكن طلب سيارة استقبال خاصة عبر نموذج الحجز أو التواصل المباشر.'
                : 'Cairo International Airport is 16 km away. Private airport pick-up can be requested via booking notes or the desk.'}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => go('/location')} className="mt-3 w-fit px-0">
            {locale === 'ar' ? 'خريطة الوصول' : 'Arrival Guide'} →
          </Button>
        </StaggerItem>

        <StaggerItem hoverLift className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1917]">
          <div>
            <FileText className="h-5 w-5 text-[#8F6235] dark:text-[#C89B68]" />
            <h2 className="mt-3 font-display text-lg font-semibold">
              {locale === 'ar' ? 'السياسات والإلغاء' : 'Stay Policies'}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
              {locale === 'ar'
                ? 'اطلع على شروط الإقامة وسياسة الخصوصية وقواعد تعديل أو إلغاء الحجوزات المباشرة.'
                : 'Review property stay rules, privacy practices, and reservation cancellation guidance.'}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => go('/cancellation')} className="mt-3 w-fit px-0">
            {t.cancellationPolicy} →
          </Button>
        </StaggerItem>
      </StaggerGrid>

      {/* Main FAQ Explorer + Quick Lookup Sidebar */}
      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-semibold">{t.faqHeading}</h2>
            {categories.length > 0 && (
              <Tabs
                activeId={selectedCat}
                onChange={setSelectedCat}
                items={[
                  { id: 'all', label: locale === 'ar' ? 'الكل' : 'All', badge: faqs.length },
                  ...categories.map((c) => ({
                    id: c.en,
                    label: locale === 'ar' ? c.ar : c.en,
                  })),
                ]}
              />
            )}
          </div>

          {filteredFaqs.length === 0 ? (
            <EmptyState
              title={locale === 'ar' ? 'لا توجد نتائج مطابقة' : 'No matching questions'}
              description={
                locale === 'ar'
                  ? 'جرّب كلمة بحث أخرى أو تواصل مباشرة مع الاستقبال.'
                  : 'Try another search term or message our 24-hour front desk directly.'
              }
              actionLabel={locale === 'ar' ? 'إعادة ضبط البحث' : 'Reset Search'}
              onAction={() => {
                setSearchQuery('');
                setSelectedCat('all');
              }}
            />
          ) : (
            <Accordion
              items={filteredFaqs.map((faq) => ({
                id: faq.id,
                kicker: locale === 'ar' ? faq.categoryAr : faq.categoryEn,
                title: locale === 'ar' ? faq.questionAr : faq.questionEn,
                content: locale === 'ar' ? faq.answerAr : faq.answerEn,
              }))}
            />
          )}
        </div>

        <aside className="space-y-6 lg:col-span-4">
          {/* Quick Manage Reservation Box */}
          <form
            onSubmit={handleQuickLookup}
            className="space-y-4 rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]"
          >
            <div className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4 text-[#8F6235] dark:text-[#C89B68]" />
              <h3 className="font-display text-lg font-semibold">{t.manageBooking}</h3>
            </div>
            <p className="text-xs text-stone-600 dark:text-stone-400">{t.lookupSubtitle}</p>
            <Field label={t.bookingReference}>
              <Input
                type="text"
                placeholder="NMC-261215-XXXXXX"
                value={quickRef}
                onChange={(e) => setQuickRef(e.target.value)}
                className="font-mono-tabular uppercase"
              />
            </Field>
            <Field label={t.email}>
              <Input
                type="email"
                value={quickEmail}
                onChange={(e) => setQuickEmail(e.target.value)}
              />
            </Field>
            <Button type="submit" className="w-full">
              {t.findReservation}
            </Button>
          </form>

          {/* 24-Hour Front Desk Direct Contacts */}
          <div className="space-y-4 rounded-xl border border-stone-200 bg-[#F2EFE9]/70 p-6 dark:border-stone-800 dark:bg-[#181512]">
            <h3 className="font-display text-lg font-semibold">
              {locale === 'ar' ? 'مكتب الاستقبال (٢٤ ساعة)' : '24-Hour Front Desk'}
            </h3>
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 shrink-0 text-[#8F6235] dark:text-[#C89B68]" />
                <a href={`tel:${hotel?.phonePrimary || '+20223900304'}`} className="font-mono-tabular hover:underline">
                  {hotel?.phonePrimary || '+20 2 23900304'}
                </a>
              </div>
              {hotel?.phoneSecondary && (
                <div className="flex items-center gap-2.5">
                  <Phone className="h-4 w-4 shrink-0 text-[#8F6235] dark:text-[#C89B68]" />
                  <a href={`tel:${hotel.phoneSecondary}`} className="font-mono-tabular hover:underline">
                    {hotel.phoneSecondary}
                  </a>
                </div>
              )}
              <div className="flex items-start gap-2.5 pt-1 text-xs text-stone-600 dark:text-stone-400">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#8F6235] dark:text-[#C89B68]" />
                <span>{hotel ? (locale === 'ar' ? hotel.addressAr : hotel.addressEn) : ''}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={copyAddress}>
                <Copy className="h-3.5 w-3.5" />
                <span>{locale === 'ar' ? 'نسخ العنوان' : 'Copy Address'}</span>
              </Button>
              <Button size="sm" onClick={() => go('/contact')}>
                {t.navContact}
              </Button>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}

/* ─────────────────────────────────────────────────────────────────────────── *
 * 2. DOWNTOWN CAIRO LOCATION & ARRIVAL PAGE (/location)
 * ─────────────────────────────────────────────────────────────────────────── */
export function LocationPage({ locale, hotel, go }: SharedPageProps) {
  const t = UI_COPY[locale];
  const { notify } = useToast();
  const [transitTab, setTransitTab] = useState('airport');

  const coordsText = `${hotel?.latitude || '30.047430'}, ${hotel?.longitude || '31.242950'}`;

  const copyCoords = () => {
    void navigator.clipboard?.writeText(coordsText);
    notify({
      tone: 'success',
      title: locale === 'ar' ? 'تم نسخ الإحداثيات' : 'Coordinates Copied',
      description: coordsText,
    });
  };

  return (
    <section className="mx-auto max-w-6xl px-6 py-14 space-y-12">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="flex flex-col justify-between space-y-6 lg:col-span-5">
          <div className="space-y-3">
            <p className="text-xs font-medium tracking-wide text-[#8F6235] dark:text-[#C89B68]">
              {locale === 'ar' ? 'وسط البلد · القاهرة' : 'DOWNTOWN CAIRO · EGYPT'}
            </p>
            <h1 className="font-display text-3xl font-semibold md:text-4xl">{t.locationHeading}</h1>
            <p className="text-sm leading-relaxed text-stone-600 dark:text-stone-400">{t.locationSub}</p>
          </div>

          <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-6 text-sm dark:border-stone-800 dark:bg-[#1C1917]">
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#8F6235] dark:text-[#C89B68]" />
              <div>
                <p className="font-semibold text-stone-900 dark:text-stone-100">
                  {hotel ? (locale === 'ar' ? hotel.addressAr : hotel.addressEn) : '8 Gawad Housny, 4th Floor, Cairo'}
                </p>
                <p className="font-mono-tabular mt-1 text-xs text-stone-500">
                  GPS: {coordsText}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-stone-100 pt-4 dark:border-stone-800">
              <Button variant="outline" size="sm" onClick={copyCoords}>
                <Copy className="h-3.5 w-3.5" />
                <span>{locale === 'ar' ? 'نسخ الإحداثيات' : 'Copy GPS'}</span>
              </Button>
              <Button size="sm" onClick={() => go('/book')}>
                {t.bookStay}
              </Button>
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-stone-200 dark:border-stone-800 lg:col-span-7">
          <iframe
            title="New Midtown Cairo Downtown Map"
            src="https://www.openstreetmap.org/export/embed.html?bbox=31.233%2C30.041%2C31.252%2C30.054&layer=mapnik&marker=30.04743%2C31.24295"
            className="h-[380px] w-full border-0 grayscale-[15%] dark:invert-[90%] dark:hue-rotate-180"
            loading="lazy"
          />
        </div>
      </div>

      {/* Verified Distance Matrix */}
      <div className="space-y-5">
        <div className="space-y-1">
          <h2 className="font-display text-2xl font-semibold">
            {locale === 'ar' ? 'المسافات إلى أبرز المعالم' : 'Verified Landmark Distances'}
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {locale === 'ar'
              ? 'مسافات فعلية من مدخل الفندق في ٨ شارع جواد حسني.'
              : 'Measured straight from New Midtown’s entrance at 8 Gawad Housny.'}
          </p>
        </div>

        <StaggerGrid className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {VERIFIED_DISTANCES.map((item) => (
            <StaggerItem
              key={item.nameEn}
              hoverLift
              className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1917]"
            >
              <div className="flex items-center justify-between gap-2">
                <Landmark className="h-4 w-4 text-[#8F6235] dark:text-[#C89B68]" />
                <span className="font-mono-tabular text-sm font-semibold text-[#8F6235] dark:text-[#C89B68]">
                  {item.dist}
                </span>
              </div>
              <h3 className="mt-3 font-display text-lg font-semibold">
                {locale === 'ar' ? item.nameAr : item.nameEn}
              </h3>
              <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                {locale === 'ar' ? item.noteAr : item.noteEn}
              </p>
            </StaggerItem>
          ))}
        </StaggerGrid>
      </div>

      {/* Getting Here Guide */}
      <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917] md:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-display text-2xl font-semibold">
            {locale === 'ar' ? 'إرشادات الوصول إلى الفندق' : 'Arrival & Transit Guide'}
          </h2>
          <Tabs
            activeId={transitTab}
            onChange={setTransitTab}
            items={[
              { id: 'airport', label: locale === 'ar' ? 'مطار القاهرة (CAI)' : 'Cairo Airport (CAI)' },
              { id: 'metro', label: locale === 'ar' ? 'مترو القاهرة' : 'Cairo Metro' },
              { id: 'dropoff', label: locale === 'ar' ? 'الوصول للمبنى' : 'Building Entrance' },
            ]}
          />
        </div>

        {transitTab === 'airport' && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <Plane className="h-4 w-4 text-[#8F6235] dark:text-[#C89B68]" />
                <span>{locale === 'ar' ? 'خدمة توصيل المطار' : 'Pre-Booked Airport Transfer'}</span>
              </div>
              <p className="text-sm text-stone-600 dark:text-stone-400">
                {locale === 'ar'
                  ? 'أرسل رقم رحلتك عند الحجز أو عبر صفحة التواصل ليقوم فريقنا بترتيب سيارة خاصة من المطار إلى شارع جواد حسني (حوالي ٣٠–٤٠ دقيقة).'
                  : 'Share your flight number in your reservation notes or via Contact to arrange a private pickup directly from Cairo International Airport (16 km).'}
              </p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <Car className="h-4 w-4 text-[#8F6235] dark:text-[#C89B68]" />
                <span>{locale === 'ar' ? 'التاكسي وتطبيقات النقل' : 'Ride-Hailing & Taxis'}</span>
              </div>
              <p className="text-sm text-stone-600 dark:text-stone-400">
                {locale === 'ar'
                  ? 'وجّه السائق إلى: ٨ شارع جواد حسني (متفرع من طلعت حرب، وسط البلد).'
                  : 'Set your drop-off pin to "8 Gawad Housny, Downtown Cairo" right beside Talaat Harb and Qasr El Nil streets.'}
              </p>
            </div>
            <div className="flex items-center">
              <Button variant="outline" onClick={() => go('/contact')}>
                {locale === 'ar' ? 'اطلب ترتيب التوصيل' : 'Request Pickup Assistance'}
              </Button>
            </div>
          </div>
        )}

        {transitTab === 'metro' && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <Train className="h-4 w-4 text-[#8F6235] dark:text-[#C89B68]" />
                <span>{locale === 'ar' ? 'محطات المترو القريبة' : 'Nearest Metro Interchanges'}</span>
              </div>
              <p className="text-sm text-stone-600 dark:text-stone-400">
                {locale === 'ar'
                  ? 'محطة محمد نجيب (الخط الثاني) ومحطة السادات / ميدان التحرير (الخطان الأول والثاني) تقعان على مسافة قصيرة سيراً على الأقدام، مما يربطك مباشرة بمصر القديمة والجيزة.'
                  : 'Mohamed Naguib Station (Line 2) and Sadat / Tahrir Station (Lines 1 & 2) are within a short walk, giving fast rail access to Coptic Cairo and Giza.'}
              </p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <Compass className="h-4 w-4 text-[#8F6235] dark:text-[#C89B68]" />
                <span>{locale === 'ar' ? 'استكشاف وسط البلد سيراً' : 'Walkable Belle Époque District'}</span>
              </div>
              <p className="text-sm text-stone-600 dark:text-stone-400">
                {locale === 'ar'
                  ? 'يمكنك الوصول سيراً إلى ميدان طلعت حرب وميدان التحرير والمتحف المصري وكورنيش النيل.'
                  : 'Talaat Harb Square, Tahrir Square, The Egyptian Museum, and Corniche El Nil are all comfortably reachable on foot.'}
              </p>
            </div>
          </div>
        )}

        {transitTab === 'dropoff' && (
          <div className="space-y-3 text-sm text-stone-600 dark:text-stone-400">
            <p>
              {locale === 'ar'
                ? 'يقع فندق نيو ميدتاون في الطابق الرابع من المبنى رقم ٨ شارع جواد حسني (يتوفر مصعد). مكتب الاستقبال متواجد على مدار ٢٤ ساعة يومياً لاستقبالكم في أي وقت ليلاً أو نهاراً.'
                : 'New Midtown is located on the 4th floor of 8 Gawad Housny (elevator access available). Our reception desk is staffed 24 hours a day to welcome both daytime and late-night arrivals.'}
            </p>
            <p className="font-mono-tabular text-xs font-semibold text-stone-800 dark:text-stone-200">
              {hotel?.phonePrimary || '+20 2 23900304'} {hotel?.phoneSecondary ? `· ${hotel.phoneSecondary}` : ''}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

/* ─────────────────────────────────────────────────────────────────────────── *
 * 3. EXPERIENCES & CAIRO SIGHTSEEING PAGE (/experiences)
 * ─────────────────────────────────────────────────────────────────────────── */
export function ExperiencesPage({
  locale,
  go,
  gallery,
}: SharedPageProps & { gallery: MediaAssetItem[] }) {
  const t = UI_COPY[locale];
  const [cat, setCat] = useState('all');

  const cairoPhotos = useMemo(
    () => gallery.filter((g) => g.category === 'cairo'),
    [gallery],
  );

  const items = useMemo(
    () => CAIRO_EXPERIENCES.filter((exp) => cat === 'all' || exp.category === cat),
    [cat],
  );

  return (
    <section className="mx-auto max-w-6xl px-6 py-14 space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-medium tracking-wide text-[#8F6235] dark:text-[#C89B68]">
            {locale === 'ar' ? 'استكشف القاهرة من وسط البلد' : 'CURATED CAIRO GUIDE'}
          </p>
          <h1 className="font-display text-3xl font-semibold md:text-4xl">{t.experiencesHeading}</h1>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {locale === 'ar'
              ? 'أبرز المعالم الفرعونية والإسلامية والقبطية والرحلات النيلية على بُعد دقائق من شارع جواد حسني.'
              : 'Top Pharaonic monuments, historic Cairo landmarks, Nile cruises, and culinary walks starting from Downtown.'}
          </p>
        </div>

        <Tabs
          activeId={cat}
          onChange={setCat}
          items={[
            { id: 'all', label: locale === 'ar' ? 'الكل' : 'All', badge: CAIRO_EXPERIENCES.length },
            { id: 'ancient', label: locale === 'ar' ? 'آثار فرعونية' : 'Ancient Wonders' },
            { id: 'historic', label: locale === 'ar' ? 'القاهرة التاريخية' : 'Historic Cairo' },
            { id: 'leisure', label: locale === 'ar' ? 'النيل والمطاعم' : 'Nile & Leisure' },
          ]}
        />
      </div>

      <StaggerGrid key={cat} className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {items.map((exp, idx) => {
          const photo = cairoPhotos.length > 0 ? cairoPhotos[idx % cairoPhotos.length] : null;
          return (
            <StaggerItem key={exp.id} hoverLift>
              <article className="grid h-full grid-cols-1 overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#1C1917] sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <ArchitecturalFrame
                    image={photo}
                    title={locale === 'ar' ? exp.titleAr : exp.titleEn}
                    locale={locale}
                    aspectClass="aspect-[4/3] sm:h-full"
                  />
                </div>
                <div className="flex flex-col justify-between p-5 sm:col-span-7">
                  <div>
                    <p className="text-xs font-medium text-[#8F6235] dark:text-[#C89B68]">
                      {locale === 'ar' ? exp.badgeAr : exp.badgeEn}
                    </p>
                    <h2 className="mt-1 font-display text-xl font-semibold">
                      {locale === 'ar' ? exp.titleAr : exp.titleEn}
                    </h2>
                    <p className="font-mono-tabular mt-1 text-xs text-stone-500">
                      {locale === 'ar' ? exp.distAr : exp.distEn}
                    </p>
                    <p className="mt-3 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                      {locale === 'ar' ? exp.descAr : exp.descEn}
                    </p>
                  </div>
                </div>
              </article>
            </StaggerItem>
          );
        })}
      </StaggerGrid>

      {/* Tour Desk Callout */}
      <div className="flex flex-wrap items-center justify-between gap-6 rounded-xl border border-stone-200 bg-[#F2EFE9]/70 p-6 dark:border-stone-800 dark:bg-[#181512] md:p-8">
        <div className="max-w-xl space-y-1.5">
          <h2 className="font-display text-2xl font-semibold">
            {locale === 'ar' ? 'تخطيط الجولات عبر مكتب الاستقبال' : '24-Hour Tour Desk Coordination'}
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {locale === 'ar'
              ? 'يمكن لفريقنا مساعدتك في حجز المواصلات أو الجولات السياحية لأهرامات الجيزة والمتحف المصري والقاهرة الإسلامية.'
              : 'Need reliable local transport or guided day planning for Giza, Saqqara, or Old Cairo? Reach our desk directly.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => go('/location')}>
            {locale === 'ar' ? 'عرض المسافات' : 'Landmark Distances'}
          </Button>
          <Button onClick={() => go('/contact')}>
            {locale === 'ar' ? 'تواصل مع الاستقبال' : 'Ask Tour Desk'}
          </Button>
        </div>
      </div>
    </section>
  );
}

/* ─────────────────────────────────────────────────────────────────────────── *
 * 4. ENHANCED FACILITIES & HYGIENE PROTOCOLS PAGE (/facilities)
 * ─────────────────────────────────────────────────────────────────────────── */
export function FacilitiesPage({
  locale,
  facilities,
  gallery,
  go,
  iconMap,
}: SharedPageProps & {
  facilities: FacilityItem[];
  gallery: MediaAssetItem[];
  iconMap: Record<string, typeof Building2>;
}) {
  const t = UI_COPY[locale];
  const [catTab, setCatTab] = useState('all');

  const facilityShowcase =
    gallery.find((g) => g.category === 'facility') ||
    gallery.find((g) => g.category === 'hero') ||
    gallery[0] ||
    null;

  const filtered = useMemo(() => {
    if (catTab === 'all') return facilities;
    if (catTab === 'dining') return facilities.filter((f) => f.category === 'dining');
    if (catTab === 'service') return facilities.filter((f) => f.category === 'service' || f.category === 'transport');
    if (catTab === 'spaces')
      return facilities.filter(
        (f) => f.category === 'spaces' || f.category === 'connectivity' || f.category === 'accommodation',
      );
    return facilities;
  }, [facilities, catTab]);

  const safetyChecklist = [
    {
      en: '24-hour front desk supervision, CCTV in common areas, and private room safety deposit boxes',
      ar: 'مكتب استقبال متواجد ٢٤ ساعة، كاميرات مراقبة في المناطق المشتركة، وخزائن أمانات بالغرف',
    },
    {
      en: 'Daily housekeeping with hotel-grade linen sanitization and guest-ready room inspection',
      ar: 'تدبير منزلي يومي مع تعقيم المفروشات وفحص شامل للغرف قبل كل وصول',
    },
    {
      en: 'High-speed complimentary Wi-Fi coverage across all private rooms, lounge, and sun terrace',
      ar: 'إنترنت لاسلكي مجاني عالي السرعة يغطي الغرف والصالة المشتركة والتراس',
    },
    {
      en: 'Smoke-free room categories paired with designated sun terrace and shared kitchenette access',
      ar: 'غرف لغير المدخنين مع شرفة مشمسة ومطبخ مشترك مجهز لراحة الإقامة الطويلة',
    },
  ];

  return (
    <section className="mx-auto max-w-6xl px-6 py-14 space-y-12">
      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6">
          <p className="text-xs font-medium tracking-wide text-[#8F6235] dark:text-[#C89B68]">
            {locale === 'ar' ? 'الخدمات والمرافق المعتمدة' : 'PROPERTY AMENITIES & CARE'}
          </p>
          <h1 className="font-display text-3xl font-semibold md:text-4xl">{t.facilitiesHeading}</h1>
          <p className="text-sm leading-relaxed text-stone-600 dark:text-stone-400">{t.facilitiesSub}</p>
          <div className="pt-2">
            <Tabs
              activeId={catTab}
              onChange={setCatTab}
              items={[
                { id: 'all', label: locale === 'ar' ? 'الكل' : 'All', badge: facilities.length },
                { id: 'dining', label: locale === 'ar' ? 'الطعام والمطبخ' : 'Dining & Tea' },
                { id: 'service', label: locale === 'ar' ? 'الخدمات والنقل' : 'Services & Transfers' },
                { id: 'spaces', label: locale === 'ar' ? 'المساحات والاتصال' : 'Spaces & Wi-Fi' },
              ]}
            />
          </div>
        </div>
        <div className="lg:col-span-6">
          <ArchitecturalFrame
            image={facilityShowcase}
            title={locale === 'ar' ? 'مرافق الضيوف في نيو ميدتاون' : 'New Midtown Guest Facilities'}
            locale={locale}
            aspectClass="aspect-[16/10] rounded-xl"
          />
        </div>
      </div>

      <StaggerGrid key={catTab} className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((f) => {
          const Icon = iconMap[f.iconName] || Building2;
          return (
            <StaggerItem
              key={f.id}
              hoverLift
              className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]"
            >
              <Icon className="h-5 w-5 text-[#8F6235] dark:text-[#C89B68]" />
              <h2 className="mt-4 font-display text-lg font-semibold">
                {locale === 'ar' ? f.nameAr : f.nameEn}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                {locale === 'ar' ? f.descriptionAr : f.descriptionEn}
              </p>
            </StaggerItem>
          );
        })}
      </StaggerGrid>

      {/* Health, Hygiene & Security Standards */}
      <div className="rounded-xl border border-stone-200 bg-[#F2EFE9]/70 p-6 dark:border-stone-800 dark:bg-[#181512] md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-xl space-y-2">
            <div className="flex items-center gap-2 text-[#8F6235] dark:text-[#C89B68]">
              <ShieldCheck className="h-5 w-5" />
              <span className="text-xs font-semibold uppercase tracking-wider">
                {locale === 'ar' ? 'معايير السلامة والنظافة' : 'Health, Safety & Security'}
              </span>
            </div>
            <h2 className="font-display text-2xl font-semibold">
              {locale === 'ar' ? 'التزامنا بالنظافة والأمان' : 'Cleanliness & Guest Security Standards'}
            </h2>
          </div>
          <Button onClick={() => go('/book')}>{t.bookStay}</Button>
        </div>
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          {safetyChecklist.map((item, i) => (
            <div
              key={i}
              className="flex items-start gap-3 rounded-lg border border-stone-200/80 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1917]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#8F6235] dark:text-[#C89B68]" />
              <p className="text-sm text-stone-700 dark:text-stone-300">
                {locale === 'ar' ? item.ar : item.en}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ─────────────────────────────────────────────────────────────────────────── *
 * 5. ABOUT NEW MIDTOWN PAGE (/about)
 * ─────────────────────────────────────────────────────────────────────────── */
export function AboutPage({
  locale,
  hotel,
  page,
  gallery,
  go,
}: SharedPageProps & { page?: ContentPageItem; gallery: MediaAssetItem[] }) {
  const t = UI_COPY[locale];
  const hero = gallery.find((g) => g.category === 'hero') || gallery[0] || null;
  const spotlight = gallery.filter((g) => g.category === 'gallery').slice(0, 3);

  const stats = [
    {
      labelEn: 'Private Room Categories',
      labelAr: 'فئات الغرف الخاصة',
      value: '8',
    },
    {
      labelEn: 'Room Footprint Range',
      labelAr: 'مساحات الغرف',
      value: '25–36 m²',
    },
    {
      labelEn: 'Front Desk Coverage',
      labelAr: 'تواجد مكتب الاستقبال',
      value: locale === 'ar' ? '٢٤ ساعة' : '24 / 7',
    },
    {
      labelEn: 'From Tahrir Square',
      labelAr: 'عن ميدان التحرير',
      value: '1.1 km',
    },
  ];

  return (
    <section className="mx-auto max-w-6xl px-6 py-14 space-y-12">
      <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6">
          <p className="text-xs font-medium tracking-wide text-[#8F6235] dark:text-[#C89B68]">
            {hotel ? (locale === 'ar' ? hotel.addressAr : hotel.addressEn) : t.heroKicker}
          </p>
          <h1 className="font-display text-3xl font-semibold md:text-4xl">
            {page ? (locale === 'ar' ? page.titleAr : page.titleEn) : t.navAbout}
          </h1>
          {page && (
            <p className="text-sm font-medium text-stone-500">
              {locale === 'ar' ? page.subtitleAr : page.subtitleEn}
            </p>
          )}
          <p className="text-base leading-relaxed text-stone-700 dark:text-stone-300">
            {page ? (locale === 'ar' ? page.bodyAr : page.bodyEn) : t.heroSubcopy}
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Button onClick={() => go('/rooms')}>{t.allRooms}</Button>
            <Button variant="outline" onClick={() => go('/reviews')}>
              {t.navReviews}
            </Button>
          </div>
        </div>
        <div className="lg:col-span-6">
          <ArchitecturalFrame
            image={hero}
            title={t.brand}
            locale={locale}
            aspectClass="aspect-[4/3] rounded-xl"
          />
        </div>
      </div>

      {/* Verified Property Stats */}
      <StaggerGrid className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {stats.map((st) => (
          <StaggerItem
            key={st.labelEn}
            hoverLift
            className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1917]"
          >
            <p className="font-mono-tabular text-2xl font-semibold text-[#8F6235] dark:text-[#C89B68]">
              {st.value}
            </p>
            <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
              {locale === 'ar' ? st.labelAr : st.labelEn}
            </p>
          </StaggerItem>
        ))}
      </StaggerGrid>

      {spotlight.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-semibold">{t.galleryHeading}</h2>
            <Button variant="ghost" size="sm" onClick={() => go('/gallery')}>
              {t.navGallery} ({gallery.length}) →
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {spotlight.map((img) => (
              <ArchitecturalFrame
                key={img.id}
                image={img}
                title={locale === 'ar' ? img.altAr : img.altEn}
                locale={locale}
                aspectClass="aspect-[4/3] rounded-xl"
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/* ─────────────────────────────────────────────────────────────────────────── *
 * 6. GUEST REVIEWS & IMPRESSIONS PAGE (/reviews)
 * ─────────────────────────────────────────────────────────────────────────── */
export function ReviewsPage({
  locale,
  reviews,
  reviewForm,
  setReviewForm,
  reviewSent,
  onSubmitReview,
}: SharedPageProps & {
  reviews: ReviewItem[];
  reviewForm: { guestName: string; rating: string; comment: string };
  setReviewForm: (next: { guestName: string; rating: string; comment: string }) => void;
  reviewSent: boolean;
  onSubmitReview: (e: React.FormEvent) => void;
}) {
  const t = UI_COPY[locale];
  const [filterText, setFilterText] = useState('');

  const avgRating = useMemo(() => {
    if (reviews.length === 0) return '5.0';
    const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
    return (sum / reviews.length).toFixed(1);
  }, [reviews]);

  const filteredReviews = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return reviews;
    return reviews.filter(
      (r) =>
        r.guestName.toLowerCase().includes(q) ||
        (r.commentEn && r.commentEn.toLowerCase().includes(q)) ||
        (r.commentAr && r.commentAr.toLowerCase().includes(q)),
    );
  }, [reviews, filterText]);

  return (
    <section className="mx-auto max-w-6xl px-6 py-14 space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-6 rounded-xl border border-stone-200 bg-white p-8 dark:border-stone-800 dark:bg-[#1C1917]">
        <div className="max-w-xl space-y-2">
          <h1 className="font-display text-3xl font-semibold md:text-4xl">{t.reviewsHeading}</h1>
          <p className="text-sm text-stone-600 dark:text-stone-400">{t.reviewsSub}</p>
        </div>
        <div className="flex items-center gap-6">
          <div>
            <p className="font-mono-tabular text-3xl font-semibold text-[#8F6235] dark:text-[#C89B68]">
              {avgRating} / 5
            </p>
            <p className="text-xs text-stone-500">
              {formatNumberLocale(reviews.length, locale)}{' '}
              {locale === 'ar' ? 'تقييمات موثقة' : 'verified guest reviews'}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <div className="relative">
            <Search className="pointer-events-none absolute start-3.5 top-3 h-4 w-4 text-stone-400" />
            <Input
              type="search"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={
                locale === 'ar'
                  ? 'ابحث بالاسم أو البلد أو الكلمة (مثال: Argentina, location, helpful...)'
                  : 'Search reviews by guest country or keyword (e.g., Argentina, breakfast, clean)...'
              }
              className="ps-10"
            />
          </div>

          {filteredReviews.length === 0 ? (
            <Alert tone="info">{t.noReviewsYet}</Alert>
          ) : (
            <StaggerGrid className="space-y-4">
              {filteredReviews.map((rev) => (
                <StaggerItem
                  key={rev.id}
                  hoverLift
                  className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1917]"
                >
                  <div className="flex items-center justify-between text-xs text-stone-500">
                    <span className="font-semibold text-stone-900 dark:text-stone-100">
                      {rev.guestName}
                      {rev.stayDate && (
                        <span className="font-mono-tabular ms-2 font-normal text-stone-400">
                          {rev.stayDate}
                        </span>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#8F6235] dark:text-[#C89B68]">
                      <Star className="h-3.5 w-3.5 fill-current" />
                      <span className="font-mono-tabular">{rev.rating}/5</span>
                    </span>
                  </div>
                  <p className="mt-2.5 text-sm leading-relaxed text-stone-700 dark:text-stone-300">
                    {locale === 'ar' ? rev.commentAr || rev.commentEn : rev.commentEn || rev.commentAr}
                  </p>
                </StaggerItem>
              ))}
            </StaggerGrid>
          )}
        </div>

        <div className="lg:col-span-5">
          <form
            onSubmit={onSubmitReview}
            className="sticky top-24 space-y-4 rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]"
          >
            <h2 className="font-display text-xl font-semibold">{t.submitReview}</h2>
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
                rows={4}
                required
                placeholder={locale === 'ar' ? 'اكتب تجربتك...' : 'Share details of your stay...'}
                value={reviewForm.comment}
                onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
              />
            </Field>
            <Button type="submit" className="w-full">
              {t.submitReview}
            </Button>
          </form>
        </div>
      </div>
    </section>
  );
}

/* ─────────────────────────────────────────────────────────────────────────── *
 * 7. STRUCTURED POLICIES PAGE (/privacy, /terms, /cancellation)
 * ─────────────────────────────────────────────────────────────────────────── */
export function PolicyPage({
  locale,
  hotel,
  slug,
  page,
  go,
}: SharedPageProps & { slug: string; page?: ContentPageItem }) {
  const t = UI_COPY[locale];

  const links = [
    { slug: 'privacy', path: '/privacy', label: t.privacyPolicy },
    { slug: 'terms', path: '/terms', label: t.termsConditions },
    { slug: 'cancellation', path: '/cancellation', label: t.cancellationPolicy },
  ];

  const liveCancellationNote =
    slug === 'cancellation' && hotel
      ? locale === 'ar'
        ? hotel.cancellationPolicyAr
        : hotel.cancellationPolicyEn
      : null;

  return (
    <section className="mx-auto max-w-6xl px-6 py-14">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1917]">
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              {locale === 'ar' ? 'السياسات الرسمية' : 'Hotel Policies'}
            </p>
            <div className="mt-3 flex flex-col gap-1.5">
              {links.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => go(item.path)}
                  className={`flex items-center justify-between rounded-lg px-3 py-2 text-start text-sm font-medium transition-colors ${
                    slug === item.slug
                      ? 'bg-[#8F6235]/10 text-[#8F6235] dark:bg-[#C89B68]/15 dark:text-[#C89B68]'
                      : 'text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800'
                  }`}
                >
                  <span>{item.label}</span>
                  {locale === 'ar' ? <ArrowLeft className="h-3.5 w-3.5" /> : <ArrowRight className="h-3.5 w-3.5" />}
                </button>
              ))}
              <button
                type="button"
                onClick={() => go('/help')}
                className="flex items-center justify-between rounded-lg px-3 py-2 text-start text-sm font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                <span>{t.helpCenterHeading}</span>
                {locale === 'ar' ? <ArrowLeft className="h-3.5 w-3.5" /> : <ArrowRight className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-[#F2EFE9]/70 p-5 text-xs text-stone-600 dark:border-stone-800 dark:bg-[#181512] dark:text-stone-400 space-y-2">
            <p className="font-semibold text-stone-900 dark:text-stone-100">
              {locale === 'ar' ? 'مواعيد الإقامة' : 'Standard Stay Hours'}
            </p>
            <p className="font-mono-tabular">
              {t.checkInTimeLabel}: {hotel?.checkInTime || '15:00'}
            </p>
            <p className="font-mono-tabular">
              {t.checkOutTimeLabel}: {hotel?.checkOutTime || '11:00'}
            </p>
            <p className="font-mono-tabular">
              {locale === 'ar' ? 'مدة الإقامة المسموحة' : 'Stay length'}: {hotel?.minStayNights || 1}–
              {hotel?.maxStayNights || 30} {t.nightsLabel}
            </p>
          </div>
        </aside>

        <article className="space-y-6 lg:col-span-8">
          <EditorialReveal className="rounded-xl border border-stone-200 bg-white p-8 dark:border-stone-800 dark:bg-[#1C1917]">
            <h1 className="font-display text-3xl font-semibold md:text-4xl">
              {page ? (locale === 'ar' ? page.titleAr : page.titleEn) : slug}
            </h1>
            {page && (
              <p className="mt-2 text-sm text-stone-500">
                {locale === 'ar' ? page.subtitleAr : page.subtitleEn}
              </p>
            )}

            {liveCancellationNote && (
              <Alert tone="info" className="mt-6">
                {liveCancellationNote}
              </Alert>
            )}

            <div className="mt-6 space-y-4 text-base leading-relaxed text-stone-700 dark:text-stone-300">
              <p>{page ? (locale === 'ar' ? page.bodyAr : page.bodyEn) : ''}</p>
              <div className="mt-6 grid grid-cols-1 gap-4 border-t border-stone-200 pt-6 dark:border-stone-800 sm:grid-cols-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
                    <Check className="h-4 w-4 text-[#8F6235] dark:text-[#C89B68]" />
                    <span>{locale === 'ar' ? 'إدارة الحجز' : 'Self-Service Lookup'}</span>
                  </div>
                  <p className="text-xs text-stone-600 dark:text-stone-400">
                    {locale === 'ar'
                      ? 'يمكنك مراجعة أو إلغاء حجزك عبر الرقم المرجعي والبريد الإلكتروني.'
                      : 'Review or cancel eligible reservations anytime with your reference code.'}
                  </p>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
                    <Phone className="h-4 w-4 text-[#8F6235] dark:text-[#C89B68]" />
                    <span>{locale === 'ar' ? 'الدعم الفوري' : 'Front Desk Support'}</span>
                  </div>
                  <p className="font-mono-tabular text-xs text-stone-600 dark:text-stone-400">
                    {hotel?.phonePrimary || '+20 2 23900304'}
                  </p>
                </div>
              </div>
            </div>
          </EditorialReveal>
        </article>
      </div>
    </section>
  );
}
