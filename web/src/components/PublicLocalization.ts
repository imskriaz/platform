'use client';

import { useActiveLanguages, useApiInfo, useAuthSession, useLanguageCatalog } from '@platform/api-client';
import { createContext, createElement, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import { useSiteBasePath } from './SitePathProvider';
import { messageTranslator, type MessageTranslator } from '../lib/messageTranslator.ts';
import { resolveBrowserLocale, resolvePathLocale } from '../lib/publicLocalization.ts';

const PublicLocalizationContext = createContext({ locale: 'en', translate: messageTranslator() });

export function PublicLocalizationProvider({ children, initialLocale }: { children: React.ReactNode; initialLocale?: string }) {
  const location = useLocation();
  const basePath = useSiteBasePath();
  const routePath = location.pathname.slice(basePath.length) || '/';
  const adminRoute = routePath === '/admin' || routePath.startsWith('/admin/');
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

  const pathLocale = resolvePathLocale(activeLanguages.data ?? [], location.pathname.slice(basePath.length));
  const locale = pathLocale ?? (info.data?.browser_locale_fallback && browserLocale
    ? browserLocale
    : info.data?.primary_locale ?? activeLanguages.data?.[0]?.locale ?? 'en');
  const catalog = useLanguageCatalog(locale, { enabled: locale !== 'en' && languagesEnabled });
  const value = useMemo(
    () => ({ locale, translate: messageTranslator(catalog.data) }),
    [catalog.data, locale],
  );

  useEffect(() => {
    if (!adminRoute) document.documentElement.lang = locale;
  }, [adminRoute, locale]);

  return createElement(PublicLocalizationContext.Provider, { value }, children);
}

export function usePublicLocalization(): { locale: string; translate: MessageTranslator } {
  return useContext(PublicLocalizationContext);
}
