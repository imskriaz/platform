import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, apiRequest, queryKeys, useLanguageCatalog, type LanguageMessageCatalog } from '@platform/api-client';
import { useQueries } from '@tanstack/react-query';
import { useAdminLocale } from '@/components/admin-v2/adminLocalization';
import { messageTranslator, type MessageTranslator } from '@/lib/messageTranslator';

/** Owner catalog text never falls through to another owner's catalog. */
export function ownerTranslator(textDomain: string, catalog?: LanguageMessageCatalog): MessageTranslator {
  return messageTranslator(catalog?.text_domain === textDomain ? catalog : undefined);
}

export function useOwnerCatalogs(locale: string, textDomains: readonly string[]) {
  const domains = useMemo(() => [...new Set(textDomains)].sort(), [textDomains]);
  const catalogs = useQueries({ queries: domains.map((textDomain) => ({
    queryKey: queryKeys.languageCatalog(locale, textDomain),
    queryFn: ({ signal }: { signal: AbortSignal }) => apiRequest<LanguageMessageCatalog>(`/api/v1/languages/${encodeURIComponent(locale)}/catalog?text_domain=${encodeURIComponent(textDomain)}`, { signal }),
    enabled: locale !== 'en',
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  })) });
  return new Map(domains.map((domain, index) => [domain, ownerTranslator(domain, revokedCatalog(catalogs[index]?.error) ? undefined : catalogs[index]?.data)]));
}

const OwnerLocalizationContext = createContext<MessageTranslator>(messageTranslator());

export function ExtensionLocalizationProvider({ textDomain, children }: { textDomain: string; children: ReactNode }) {
  const locale = useAdminLocale();
  const catalog = useLanguageCatalog(locale, { textDomain, enabled: locale !== 'en', retry: false });
  const translate = useMemo(() => ownerTranslator(textDomain, revokedCatalog(catalog.error) ? undefined : catalog.data), [textDomain, catalog.data, catalog.error]);
  return <OwnerLocalizationContext.Provider value={translate}>{children}</OwnerLocalizationContext.Provider>;
}

export function useExtensionTranslations(): MessageTranslator { return useContext(OwnerLocalizationContext); }

export function useExtensionCatalogState(textDomain: string) {
  const locale = useAdminLocale();
  const catalog = useLanguageCatalog(locale, { textDomain, enabled: locale !== 'en', retry: false });
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  return {
    unavailable: hydrated && locale !== 'en' && (catalog.isError || Boolean(catalog.data && catalog.data.text_domain !== textDomain)),
    missing: catalog.error instanceof ApiError && catalog.error.status === 404,
    retry: () => { void catalog.refetch(); },
  };
}

function revokedCatalog(error: unknown) { return error instanceof ApiError && [401, 403, 404].includes(error.status); }
