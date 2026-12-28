'use client';

import { setClientLocale } from '@/lib/i18n';
import { useTranslations } from '@/lib/i18n/client';
import { Locale } from '@/lib/i18n/locale';
import { cn } from '@/lib/utils';

/**
 * Language switcher: **EN | العربية**.
 *
 * The initial selection reflects the server-rendered device preference or override.
 * Choosing a language writes the cookie and reloads the page. A reload is deliberate:
 * the root layout renders `<html lang dir>` and every Server Component translates from
 * the cookie, so a client-only re-render would leave the document direction and the
 * server-rendered copy in the previous language. One reload makes the whole tree —
 * server and client — switch together, and the cookie keeps the choice across
 * navigation and refreshes.
 */
const OPTIONS: Array<{ locale: Locale; label: string; aria: string }> = [
  { locale: 'en', label: 'EN', aria: 'English' },
  { locale: 'ar', label: 'العربية', aria: 'العربية' },
];

export function LanguageToggle({ className }: { className?: string }) {
  const { locale: active } = useTranslations();

  return (
    <div
      role="group"
      aria-label="Language"
      className={cn(
        'inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-semibold',
        className,
      )}
    >
      {OPTIONS.map((option) => {
        const isActive = active === option.locale;
        return (
          <button
            key={option.locale}
            type="button"
            lang={option.locale}
            aria-label={option.aria}
            aria-pressed={isActive}
            onClick={() => {
              if (active !== option.locale) {
                setClientLocale(option.locale);
              }
            }}
            className={cn(
              'flex h-8 items-center rounded-md px-2.5 transition-colors',
              isActive
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
