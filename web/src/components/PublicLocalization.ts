'use client';

import { useActiveLanguages, useApiInfo, useAuthSession, useLanguageCatalog } from '@platform/api-client';
import { createContext, createElement, useContext, useEffect, useMemo, useState } from 'react';
import { messageTranslator, type MessageTranslator } from '../lib/messageTranslator.ts';
import { resolveBrowserLocale } from '../lib/publicLocalization.ts';

const PublicLocalizationContext = createContext({ locale: 'en', translate: messageTranslator() });

export function PublicLocalizationProvider({ children, initialLocale }: { children: React.ReactNode; initialLocale?: string }) {
  const info = useApiInfo();
  const privateSite = info.data?.status === 'private';
  const session = useAuthSession({ enabled: privateSite, retry: false });
  const languagesEnabled = info.isSuccess && (!privateSite || session.data?.authenticated === true);
  const activeLanguages = useActiveLanguages({ enabled: languagesEnabled, retry: false });
  const [browserLocale, setBrowserLocale] = useState<string | undefined>(initialLocale);

  useEffect(() => {
    setBrowserLocale(resolveBrowserLocale(
      activeLanguages.data ?? [],
      navigator.languages?.length ? navigator.languages : [navigator.language],
    ));
  }, [activeLanguages.data]);

  const locale = info.data?.browser_locale_fallback && browserLocale
    ? browserLocale
    : info.data?.primary_locale ?? activeLanguages.data?.[0]?.locale ?? 'en';
  const catalog = useLanguageCatalog(locale, { enabled: locale !== 'en' && languagesEnabled });
  const value = useMemo(
    () => ({ locale, translate: messageTranslator(catalog.data) }),
    [catalog.data, locale],
  );

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return createElement(PublicLocalizationContext.Provider, { value }, children);
}

export function usePublicLocalization(): { locale: string; translate: MessageTranslator } {
  return useContext(PublicLocalizationContext);
}
