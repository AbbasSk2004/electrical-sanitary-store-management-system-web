/**
 * Interface languages.
 *
 * A manual selection takes precedence over the browser's preferred language.
 */
export type Locale = 'en' | 'ar';

export const SUPPORTED_LOCALES: readonly Locale[] = ['en', 'ar'] as const;
export const DEFAULT_LOCALE: Locale = 'en';

/** Cookie read by both the server helpers and the language switcher. */
export const LOCALE_COOKIE_NAME = 'store_locale';

/** One year — the preference should survive long after a single visit. */
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Normalise an arbitrary tag (`ar-LB`, `EN`, `en-US`) into a supported locale. */
export function parseLocale(value: string | null | undefined): Locale | null {
  if (!value) {
    return null;
  }
  const primary = value.trim().toLowerCase().split(/[-_,;]/)[0];
  return primary === 'ar' ? 'ar' : primary === 'en' ? 'en' : null;
}

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'ar';
}

/** Only the first preferred language determines the default. For example,
 * French with Arabic as a secondary preference should still open in English. */
export function resolveWebsiteLocale(
  selection: string | null | undefined,
  acceptLanguage: string | null | undefined,
): Locale {
  if (isLocale(selection)) return selection;
  let best = 0;
  let locale: Locale = DEFAULT_LOCALE;
  for (const item of acceptLanguage?.split(',') ?? []) {
    const match = /^([a-z]{1,8}(?:[-_][a-z0-9]{1,8})*|\*)\s*(?:;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?$/i.exec(item.trim());
    if (!match) continue;
    const weight = Number(match[2] ?? 1);
    if (weight <= best) continue;
    best = weight;
    locale = parseLocale(match[1]) ?? DEFAULT_LOCALE;
  }
  return locale;
}

/** Text direction for a locale. */
export function localeDirection(locale: Locale): 'ltr' | 'rtl' {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

/** `Intl` locale used for date formatting (Latin digits in both languages). */
export function dateLocale(locale: Locale): string {
  return locale === 'ar' ? 'ar-LB-u-nu-latn' : 'en-GB';
}
