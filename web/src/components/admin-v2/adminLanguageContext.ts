import type { ActiveLanguage } from '@alumnicommons/api-client';
import { useCallback, useEffect, useMemo, useState } from 'react';

export const ADMIN_LANGUAGE_CHANGED_EVENT = 'alumnicommons:admin-language-changed';

type LanguageStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function adminLanguageStorageKey(siteID: string): string {
  return `alumnicommons.adminLanguage.${siteID}`;
}

export function selectedAdminLanguage(
  languages: readonly ActiveLanguage[],
  rememberedLocale: string | null,
  primaryLocale: string | null,
): ActiveLanguage | undefined {
  for (const locale of [rememberedLocale, primaryLocale]) {
    const language = languages.find((candidate) => candidate.locale === locale);
    if (language) return language;
  }
  return languages[0];
}

export function readRememberedAdminLanguage(storage: LanguageStorage, siteID: string): string | null {
  try {
    return storage.getItem(adminLanguageStorageKey(siteID));
  } catch {
    return null;
  }
}

export function rememberAdminLanguage(storage: LanguageStorage, siteID: string, locale: string): void {
  try {
    storage.setItem(adminLanguageStorageKey(siteID), locale);
  } catch {
    // The selected language remains usable for this page when persistence is unavailable.
  }
}

export function useAdminLanguageSelection({
  languages,
  primaryLocale,
  siteID,
}: {
  languages: readonly ActiveLanguage[];
  primaryLocale: string | null;
  siteID: string | null;
}) {
  const [rememberedLocale, setRememberedLocale] = useState<string | null>(null);
  const [storageReady, setStorageReady] = useState(false);

  useEffect(() => {
    if (!siteID) {
      setRememberedLocale(null);
      setStorageReady(true);
      return;
    }
    setStorageReady(false);
    const read = () => {
      setRememberedLocale(readRememberedAdminLanguage(window.localStorage, siteID));
      setStorageReady(true);
    };
    const changed = (event: Event) => {
      const detail = (event as CustomEvent<{ siteID?: string }>).detail;
      if (!detail?.siteID || detail.siteID === siteID) read();
    };
    read();
    window.addEventListener('storage', read);
    window.addEventListener(ADMIN_LANGUAGE_CHANGED_EVENT, changed);
    return () => {
      window.removeEventListener('storage', read);
      window.removeEventListener(ADMIN_LANGUAGE_CHANGED_EVENT, changed);
    };
  }, [siteID]);

  const language = useMemo(
    () => selectedAdminLanguage(languages, rememberedLocale, primaryLocale),
    [languages, primaryLocale, rememberedLocale],
  );

  const selectLanguage = useCallback((locale: string) => {
    if (!siteID || !languages.some((candidate) => candidate.locale === locale)) return;
    rememberAdminLanguage(window.localStorage, siteID, locale);
    setRememberedLocale(locale);
    window.dispatchEvent(new CustomEvent(ADMIN_LANGUAGE_CHANGED_EVENT, { detail: { siteID, locale } }));
  }, [languages, siteID]);

  useEffect(() => {
    if (!storageReady || !language || !siteID || language.locale === rememberedLocale) return;
    selectLanguage(language.locale);
  }, [language, rememberedLocale, selectLanguage, siteID, storageReady]);

  return { language, selectLanguage };
}
