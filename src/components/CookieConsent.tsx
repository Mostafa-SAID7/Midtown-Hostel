import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Cookie, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import type { Locale } from '../shared/types';
import { Button, Drawer, useToast } from './ui';
import { EDITORIAL_EASE } from './MotionPrimitives';

const CONSENT_STORAGE_KEY = 'nm_cookie_consent_v1';

export interface CookieConsentState {
  essential: true;
  analytics: boolean;
  version: number;
  updatedAt: string;
}

interface CookieConsentContextValue {
  consent: CookieConsentState | null;
  openPreferences: () => void;
  acceptAll: () => void;
  rejectOptional: () => void;
}

const CookieConsentContext = createContext<CookieConsentContextValue | null>(null);

export function useCookieConsent() {
  const ctx = useContext(CookieConsentContext);
  if (!ctx) {
    throw new Error('useCookieConsent must be used within CookieConsentProvider');
  }
  return ctx;
}

export function CookieConsentProvider({
  locale,
  onNavigatePolicy,
  children,
}: {
  locale: Locale;
  onNavigatePolicy?: (subPath: string) => void;
  children: ReactNode;
}) {
  const { notify } = useToast();
  const [consent, setConsent] = useState<CookieConsentState | null>(null);
  const [bannerVisible, setBannerVisible] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [analyticsDraft, setAnalyticsDraft] = useState(true);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CookieConsentState;
        if (parsed && parsed.version === 1) {
          setConsent(parsed);
          setAnalyticsDraft(Boolean(parsed.analytics));
          setBannerVisible(false);
          return;
        }
      }
    } catch {
      // Ignore corrupt consent entry and re-prompt
    }
    setBannerVisible(true);
  }, []);

  const persistConsent = (analytics: boolean, showToast = true) => {
    const next: CookieConsentState = {
      essential: true,
      analytics,
      version: 1,
      updatedAt: new Date().toISOString(),
    };
    setConsent(next);
    setAnalyticsDraft(analytics);
    setBannerVisible(false);
    setDrawerOpen(false);
    try {
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota failure
    }
    if (showToast) {
      notify({
        tone: 'success',
        title: locale === 'ar' ? 'تم حفظ تفضيلات الكوكيز' : 'Cookie Preferences Saved',
        description: analytics
          ? locale === 'ar'
            ? 'تم تفعيل ملفات التعريف الأساسية والتحليلية.'
            : 'Essential and analytics preferences have been saved.'
          : locale === 'ar'
            ? 'تم تفعيل ملفات التعريف الأساسية فقط.'
            : 'Only essential cookies are active.',
      });
    }
  };

  const openPreferences = () => {
    setAnalyticsDraft(consent ? consent.analytics : true);
    setDrawerOpen(true);
  };

  return (
    <CookieConsentContext.Provider
      value={{
        consent,
        openPreferences,
        acceptAll: () => persistConsent(true),
        rejectOptional: () => persistConsent(false),
      }}
    >
      {children}

      {/* Bottom-Center Compact Cookie Consent Modal */}
      <AnimatePresence>
        {bannerVisible && !drawerOpen && (
          <motion.aside
            role="dialog"
            aria-label={locale === 'ar' ? 'إشعار ملفات تعريف الارتباط' : 'Cookie Consent'}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.25, ease: EDITORIAL_EASE }}
            className="fixed bottom-4 left-1/2 z-50 w-[calc(100%-1.5rem)] max-w-2xl -translate-x-1/2 rounded-xl border border-stone-200 bg-white/95 p-4 shadow-xl backdrop-blur-md dark:border-stone-800 dark:bg-[#1C1917]/95 sm:p-5"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <Cookie className="mt-0.5 h-5 w-5 shrink-0 text-[#8F6235] dark:text-[#C89B68]" />
                <div className="space-y-1 text-xs leading-relaxed text-stone-600 dark:text-stone-300">
                  <p className="font-semibold text-stone-900 dark:text-stone-100">
                    {locale === 'ar' ? 'ملفات تعريف الارتباط وتفضيلات الخصوصية' : 'Cookies & Privacy Preferences'}
                  </p>
                  <p>
                    {locale === 'ar'
                      ? 'نستخدم ملفات تعريف أساسية لتذكر اللغة والمظهر وتسهيل الحجز، مع خيار تفعيل ملفات تحسين التجربة.'
                      : 'We use essential cookies to preserve your language, theme, and booking session, plus optional analytics.'}{' '}
                    {onNavigatePolicy && (
                      <button
                        type="button"
                        onClick={() => onNavigatePolicy('/privacy')}
                        className="font-medium text-[#8F6235] underline underline-offset-2 dark:text-[#C89B68]"
                      >
                        {locale === 'ar' ? 'سياسة الخصوصية' : 'Privacy Policy'}
                      </button>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={openPreferences}
                  className="whitespace-nowrap"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>{locale === 'ar' ? 'تخصيص' : 'Customize'}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => persistConsent(false)}
                  className="whitespace-nowrap"
                >
                  {locale === 'ar' ? 'الأساسية فقط' : 'Essential Only'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => persistConsent(true)}
                  className="whitespace-nowrap"
                >
                  {locale === 'ar' ? 'قبول الكل' : 'Accept All'}
                </Button>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Customize Cookie Preferences Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        side="end"
        title={locale === 'ar' ? 'إدارة تفضيلات الكوكيز' : 'Manage Cookie Preferences'}
      >
        <div className="flex flex-col gap-5 text-sm">
          <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-400">
            {locale === 'ar'
              ? 'اختر الفئات التي تسمح بها أثناء تصفح موقع نيو ميدتاون القاهرة. يمكنك تعديل اختيارك في أي وقت من أسفل الصفحة.'
              : 'Control which cookie categories remain active while browsing New Midtown Cairo. You can adjust these choices anytime from the footer.'}
          </p>

          {/* Category 1: Essential (Locked Active) */}
          <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#171411]">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-semibold text-stone-900 dark:text-stone-100">
                  <ShieldCheck className="h-4 w-4 text-[#8F6235] dark:text-[#C89B68]" />
                  <span>{locale === 'ar' ? 'ملفات التعريف الأساسية' : 'Essential Cookies'}</span>
                </div>
                <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                  {locale === 'ar'
                    ? 'ضرورية لتذكر اللغة (EN/AR)، الوضع الفاتح/الداكن، وجلسة التحقق من التوافر والحجز المباشر.'
                    : 'Required for bilingual language state, light/dark mode persistence, and direct booking session integrity.'}
                </p>
              </div>
              <span className="shrink-0 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {locale === 'ar' ? 'مفعّلة دائماً' : 'Always Active'}
              </span>
            </div>
          </div>

          {/* Category 2: Analytics & Experience (Toggleable Switch) */}
          <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#171411]">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="font-semibold text-stone-900 dark:text-stone-100">
                  {locale === 'ar' ? 'التحليلات وتحسين التجربة' : 'Analytics & Experience'}
                </p>
                <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                  {locale === 'ar'
                    ? 'تساعدنا في تحسين سرعة البحث عن الغرف وتذكر آخر تفضيلات التصفح.'
                    : 'Helps measure room search performance and remember your preferred browsing filters.'}
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={analyticsDraft}
                aria-label={locale === 'ar' ? 'تفعيل تحليلات التجربة' : 'Toggle analytics cookies'}
                onClick={() => setAnalyticsDraft((prev) => !prev)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8F6235] ${
                  analyticsDraft
                    ? 'border-[#8F6235] bg-[#8F6235] dark:border-[#C89B68] dark:bg-[#C89B68]'
                    : 'border-stone-300 bg-stone-200 dark:border-stone-700 dark:bg-stone-800'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform dark:bg-[#12100E] ${
                    analyticsDraft
                      ? locale === 'ar'
                        ? '-translate-x-5'
                        : 'translate-x-6'
                      : locale === 'ar'
                        ? '-translate-x-1'
                        : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="mt-2 flex flex-col gap-2 border-t border-stone-200 pt-4 dark:border-stone-800">
            <Button type="button" onClick={() => persistConsent(analyticsDraft)} className="w-full">
              {locale === 'ar' ? 'حفظ التفضيلات' : 'Save Preferences'}
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => persistConsent(false)}>
                {locale === 'ar' ? 'الأساسية فقط' : 'Essential Only'}
              </Button>
              <Button type="button" variant="secondary" size="sm" onClick={() => persistConsent(true)}>
                {locale === 'ar' ? 'قبول الكل' : 'Accept All'}
              </Button>
            </div>
          </div>
        </div>
      </Drawer>
    </CookieConsentContext.Provider>
  );
}
