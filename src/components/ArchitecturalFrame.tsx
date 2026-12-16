import { useState } from 'react';
import { Building2, ImageOff } from 'lucide-react';
import type { Locale, MediaAssetItem } from '../shared/types';

interface ArchitecturalFrameProps {
  image?: MediaAssetItem | null;
  title: string;
  subtitle?: string;
  locale: Locale;
  aspectClass?: string;
  badgeText?: string;
}

export function ArchitecturalFrame({
  image,
  title,
  subtitle,
  locale,
  aspectClass = 'aspect-[4/3]',
}: ArchitecturalFrameProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (image && !imgFailed) {
    return (
      <div
        className={`relative overflow-hidden bg-stone-200 dark:bg-stone-800 ${aspectClass}`}
      >
        <img
          src={image.storagePath}
          alt={locale === 'ar' ? image.altAr : image.altEn}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden border border-stone-200/80 bg-gradient-to-br from-[#F3EFE8] via-[#EBE4D8] to-[#E2D8C8] p-6 text-stone-800 dark:border-stone-800 dark:from-[#1D1A17] dark:via-[#231F1B] dark:to-[#171411] dark:text-stone-200 ${aspectClass}`}
    >
      {/* Subtle architectural Khedivial arch SVG motif */}
      <svg
        aria-hidden="true"
        viewBox="0 0 320 220"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14] dark:opacity-[0.18]"
        preserveAspectRatio="xMidYMid slice"
      >
        <path
          d="M40 220 V95 C40 42 105 18 160 18 C215 18 280 42 280 95 V220"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <path
          d="M72 220 V102 C72 62 115 44 160 44 C205 44 248 62 248 102 V220"
          fill="none"
          stroke="currentColor"
          strokeWidth="0.9"
        />
        <line x1="20" y1="185" x2="300" y2="185" stroke="currentColor" strokeWidth="0.7" />
        <line x1="160" y1="18" x2="160" y2="220" stroke="currentColor" strokeWidth="0.5" strokeDasharray="3 4" />
      </svg>

      <div className="relative z-10 flex items-center justify-between text-xs text-stone-600 dark:text-stone-400">
        <span className="inline-flex items-center gap-1.5">
          <Building2 className="h-3.5 w-3.5 text-[#8F6235] dark:text-[#C89B68]" />
          <span>{locale === 'ar' ? '٨ جواد حسني · وسط البلد' : '8 Gawad Housny · Cairo'}</span>
        </span>
        <span className="inline-flex items-center gap-1 opacity-75">
          <ImageOff className="h-3.5 w-3.5" />
        </span>
      </div>

      <div className="relative z-10 space-y-1">
        <p className="line-clamp-2 break-words font-display text-lg font-medium leading-snug text-stone-900 dark:text-stone-100">
          {title}
        </p>
        <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-400">
          {subtitle ||
            (locale === 'ar'
              ? 'صورة الغرفة بانتظار الرفع من مكتبة الوسائط في لوحة التحكم'
              : 'Authorized photography slot ready for upload in Staff Media Library')}
        </p>
      </div>
    </div>
  );
}
