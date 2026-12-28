import { DEFAULT_LOCALE, Locale } from './locale';
import { EN_DICTIONARY } from './dictionary';

/**
 * Translate an Arabic source string into the active locale.
 *
 * ## Why the keys are the original Arabic text
 *
 * The application was written in Arabic and every user-facing string already
 * exists in the codebase. Keying the dictionary by that exact Arabic string means
 * the Arabic interface is preserved **verbatim** — there is no second copy to
 * drift — and the English catalogue is an additive overlay. A string that has not
 * been translated yet falls back to Arabic rather than rendering a raw key.
 *
 * `t('نص {0}', [value])` supports placeholders so a template literal keeps its
 * interpolation: `{0}`, `{1}` … map to the entries of an array, or `{name}` to a
 * `Record` passed as the second argument.
 */
export type TParams =
  | Record<string, string | number | null | undefined>
  | Array<string | number | null | undefined>;

function format(text: string, params?: TParams): string {
  if (!params) {
    return text;
  }

  if (Array.isArray(params)) {
    return text.replace(/\{(\d+)\}/g, (_match, index: string) => {
      const value = params[Number(index)];
      return value === undefined || value === null ? '' : String(value);
    });
  }

  return text.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = params[name];
    return value === undefined || value === null ? '' : String(value);
  });
}

/**
 * Translate for an explicit locale. Used by server helpers that already resolved
 * the request locale, and by `t()` below.
 */
export function translate(locale: Locale, key: string, params?: TParams): string {
  if (locale === 'ar') {
    return format(key, params);
  }

  return format(EN_DICTIONARY[key] ?? key, params);
}

/** Default translator used across the application. */
export function translateDefault(key: string, params?: TParams): string {
  return translate(DEFAULT_LOCALE, key, params);
}
