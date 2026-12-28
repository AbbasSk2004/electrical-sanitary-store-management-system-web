import { cookies, headers } from 'next/headers';
import { cache } from 'react';

import { translations } from './index';
import { LOCALE_COOKIE_NAME, resolveWebsiteLocale } from './locale';

/** The React server cache is scoped to one request, including nested components. */
export const getServerLocale = cache(async () => {
  const [jar, request] = await Promise.all([cookies(), headers()]);
  return resolveWebsiteLocale(jar.get(LOCALE_COOKIE_NAME)?.value, request.get('accept-language'));
});

export async function getServerTranslations() {
  return translations[await getServerLocale()];
}
