import { useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import type { Locale, ThemeMode } from './shared/types';
import { ToastProvider } from './components/ui';
import { CookieConsentProvider } from './components/CookieConsent';
import { OfflineIndicator } from './pwa/PWAControls';
import { PublicWebsite } from './apps/website/PublicWebsite';
import { AdminDashboard } from './apps/admin/AdminDashboard';

function detectInitialLocale(): Locale {
  const path = window.location.pathname;
  if (path.startsWith('/ar')) return 'ar';
  if (path.startsWith('/en')) return 'en';
  const stored = localStorage.getItem('nm_locale');
  return stored === 'ar' ? 'ar' : 'en';
}

function detectInitialTheme(): ThemeMode {
  const stored = localStorage.getItem('nm_theme');
  if (stored === 'dark' || stored === 'light') return stored;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export default function App() {
  const [path, setPath] = useState<string>(() => window.location.pathname + window.location.search);
  const [locale, setLocale] = useState<Locale>(detectInitialLocale);
  const [theme, setTheme] = useState<ThemeMode>(detectInitialTheme);

  useEffect(() => {
    const onPopState = () => {
      setPath(window.location.pathname + window.location.search);
      if (window.location.pathname.startsWith('/ar')) setLocale('ar');
      if (window.location.pathname.startsWith('/en')) setLocale('en');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('nm_locale', locale);
  }, [locale]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('nm_theme', theme);
  }, [theme]);

  const navigate = (nextPath: string) => {
    window.history.pushState({}, '', nextPath);
    setPath(nextPath);
  };

  const toggleLocale = () => {
    const nextLocale: Locale = locale === 'en' ? 'ar' : 'en';
    setLocale(nextLocale);
    if (!path.startsWith('/admin')) {
      const stripped = path.replace(/^\/(en|ar)/, '') || '/';
      navigate(`/${nextLocale}${stripped === '/' ? '' : stripped}`);
    }
  };

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <CookieConsentProvider
          locale={locale}
          onNavigatePolicy={(sub) => navigate(`/${locale}${sub}`)}
        >
          {path.startsWith('/admin') ? (
            <AdminDashboard
              locale={locale}
              theme={theme}
              onNavigatePublic={() => navigate(`/${locale}`)}
              onToggleLocale={toggleLocale}
              onToggleTheme={toggleTheme}
            />
          ) : (
            <PublicWebsite
              path={path}
              locale={locale}
              theme={theme}
              onNavigate={navigate}
              onToggleLocale={toggleLocale}
              onToggleTheme={toggleTheme}
            />
          )}
          <OfflineIndicator locale={locale} />
        </CookieConsentProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
