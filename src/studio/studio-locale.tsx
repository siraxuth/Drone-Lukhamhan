'use client';

import { createContext, useContext } from 'react';

export type StudioLocale = 'th' | 'en';
export type StudioTranslate = (thai: string, english: string) => string;
export const studioTranslations = {
  th: ((thai: string) => thai) as StudioTranslate,
  en: ((_thai: string, english: string) => english) as StudioTranslate,
};
export const StudioLocaleContext = createContext<StudioLocale>('th');
export function useStudioLocale() {
  const locale = useContext(StudioLocaleContext);
  return studioTranslations[locale];
}
