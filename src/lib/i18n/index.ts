import { countText, type CountNoun } from './counts';
import { DEFAULT_LOCALE, LOCALE_COOKIE_MAX_AGE, LOCALE_COOKIE_NAME, type Locale, parseLocale } from './locale';
import { translate, type TParams } from './translate';

export type Translator = (key: string, params?: TParams) => string;

function bind(locale: Locale) {
  return {
    locale,
    t: (key: string, params?: TParams) => translate(locale, key, params),
    countLabel: (noun: CountNoun, count: number) => countText(locale, noun, count),
  };
}

// Both dictionaries are immutable. Each server render and client provider chooses one.
export const translations = { en: bind('en'), ar: bind('ar') } as const;

/** Browser-only utilities and API calls use the language actually rendered by the server. */
export function getLocale(): Locale {
  return typeof document === 'undefined'
    ? DEFAULT_LOCALE
    : parseLocale(document.documentElement.lang) ?? DEFAULT_LOCALE;
}

export function t(key: string, params?: TParams): string {
  return translate(getLocale(), key, params);
}

export function setClientLocale(locale: Locale): void {
  document.cookie = `${LOCALE_COOKIE_NAME}=${locale}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
  window.location.reload();
}
