'use client';

import { useActiveLanguages, useApiInfo, useLanguageCatalog } from '@platform/api-client';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { messageTranslator, type MessageTranslator } from '@/lib/messageTranslator';
import { resolveBrowserLocale } from '@/lib/publicLocalization';

const PublicLocalizationContext = createContext({ locale: 'en', translate: messageTranslator() });

export function PublicLocalizationProvider({ children }: { children: React.ReactNode }) {
  const info = useApiInfo();
  const activeLanguages = useActiveLanguages({ retry: false });
  const [browserLocale, setBrowserLocale] = useState<string>();

  useEffect(() => {
    setBrowserLocale(resolveBrowserLocale(
      activeLanguages.data ?? [],
      navigator.languages?.length ? navigator.languages : [navigator.language],
    ));
  }, [activeLanguages.data]);

  const locale = info.data?.browser_locale_fallback && browserLocale
    ? browserLocale
    : info.data?.primary_locale ?? activeLanguages.data?.[0]?.locale ?? 'en';
  const catalog = useLanguageCatalog(locale, { enabled: locale !== 'en' });
  const value = useMemo(
    () => ({ locale, translate: messageTranslator(catalog.data?.messages) }),
    [catalog.data?.messages, locale],
  );

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return <PublicLocalizationContext.Provider value={value}>{children}</PublicLocalizationContext.Provider>;
}

export function usePublicLocalization(): { locale: string; translate: MessageTranslator } {
  return useContext(PublicLocalizationContext);
}
