'use client';

import { createContext, useContext } from 'react';

import { translations } from './index';
import { DEFAULT_LOCALE, type Locale } from './locale';

export const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

export function useTranslations() {
  return translations[useContext(LocaleContext)];
}
