import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, Share2, Smartphone, WifiOff } from 'lucide-react';
import type { Locale } from '../shared/types';
import { Button, Dialog, useToast } from '../components/ui';
import { usePWAInstall } from './usePWAInstall';
import { useOnlineStatus } from './useOnlineStatus';

export function PWAInstallButton({
  locale,
  variant = 'outline',
  compact = false,
}: {
  locale: Locale;
  variant?: 'outline' | 'ghost' | 'secondary' | 'primary';
  compact?: boolean;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const { notify } = useToast();

  if (isInstalled) return null;

  const handleChromiumInstall = async () => {
    const ok = await install();
    if (ok) {
      notify({
        tone: 'success',
        title: locale === 'ar' ? 'تم تثبيت التطبيق' : 'App Installed',
        description:
          locale === 'ar'
            ? 'أصبح نيو ميدتاون متاحاً على شاشتك الرئيسية.'
            : 'New Midtown Cairo has been added to your device.',
      });
    }
  };

  if (isInstallable) {
    return (
      <Button
        type="button"
        variant={variant}
        size="sm"
        onClick={() => void handleChromiumInstall()}
        className={compact ? 'h-7 px-2.5 text-xs' : ''}
      >
        <Download className="h-3.5 w-3.5" />
        <span className="whitespace-nowrap">
          {locale === 'ar' ? 'تثبيت التطبيق' : 'Install App'}
        </span>
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button
          type="button"
          variant={variant}
          size="sm"
          onClick={() => setShowIOSGuide(true)}
          className={compact ? 'h-7 px-2.5 text-xs' : ''}
        >
          <Smartphone className="h-3.5 w-3.5" />
          <span className="whitespace-nowrap">
            {locale === 'ar' ? 'إضافة للشاشة الرئيسية' : 'Add App'}
          </span>
        </Button>

        <Dialog
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          size="sm"
          title={locale === 'ar' ? 'تثبيت التطبيق على iPhone / iPad' : 'Install on iPhone & iPad'}
        >
          <div className="space-y-4 text-sm text-stone-700 dark:text-stone-300">
            <p className="leading-relaxed">
              {locale === 'ar'
                ? 'أضف نيو ميدتاون القاهرة إلى شاشتك الرئيسية للوصول السريع إلى حجزك وتفاصيل الفندق:'
                : 'Add New Midtown Cairo to your home screen for quick access to your booking details and Cairo arrival directions:'}
            </p>
            <ol className="space-y-2.5 text-xs leading-relaxed">
              <li className="flex items-start gap-2.5 rounded-lg border border-stone-200 p-3 dark:border-stone-800">
                <Share2 className="mt-0.5 h-4 w-4 shrink-0 text-[#8F6235] dark:text-[#C89B68]" />
                <span>
                  {locale === 'ar'
                    ? '١. اضغط على زر المشاركة (Share) في شريط سفاري.'
                    : '1. Tap the Share button in the Safari browser toolbar.'}
                </span>
              </li>
              <li className="flex items-start gap-2.5 rounded-lg border border-stone-200 p-3 dark:border-stone-800">
                <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#8F6235] dark:text-[#C89B68]" />
                <span>
                  {locale === 'ar'
                    ? '٢. مرّر للأسفل واختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).'
                    : '2. Scroll down and select "Add to Home Screen".'}
                </span>
              </li>
            </ol>
            <Button type="button" onClick={() => setShowIOSGuide(false)} className="w-full">
              {locale === 'ar' ? 'حسناً' : 'Got It'}
            </Button>
          </div>
        </Dialog>
      </>
    );
  }

  return null;
}

export function OfflineIndicator({ locale }: { locale: Locale }) {
  const isOnline = useOnlineStatus();

  return (
    <AnimatePresence>
      {!isOnline && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="fixed bottom-4 start-4 z-50 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900 shadow-lg dark:border-amber-800 dark:bg-[#231A10] dark:text-amber-200"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span className="whitespace-nowrap">
            {locale === 'ar'
              ? 'أنت غير متصل — التوافر والحجز المباشر يحتاجان إلى اتصال بالإنترنت'
              : 'You are offline — live availability and reservations require an internet connection'}
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
