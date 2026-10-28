'use client';

import { useMemo, type ReactNode } from 'react';
import { useLanguageCatalog } from '@platform/api-client';
import { messageTranslator } from '@/lib/messageTranslator';
import { FormsHostProvider, type FormsHost as FormsHostContract } from '@platform/forms/browser/host';
import { SiteLink, useSiteBasePath, useSiteHref } from '@/components/SitePathProvider';
import { usePublicLocalization } from '@/components/PublicLocalization';
import { AdminWorkspace } from '@/components/admin-v2/AdminWorkspace';
import {
  AdminListTable, AdminListEmpty, AdminListFilters, AdminListBottomControls,
  AdminListPagination, AdminListPrimaryAction, AdminListPrimaryLine,
  AdminListRowActions, AdminListSearch, AdminListStatus, AdminListToolbar,
} from '@/components/admin-v2/AdminList';
import { localizeAdminSchema, useAdminTranslations, useAdminLocale } from '@/components/admin-v2/adminLocalization';
import { useUnsavedChanges } from '@/components/admin-v2/useUnsavedChanges';
import { useCustomiserFrameMode } from '@/lib/useCustomiserFrameMode';

const host = Object.freeze({
  SiteLink, useSiteBasePath, useSiteHref, usePublicLocalization: useFormsPublicLocalization,
  useAdminTranslations: useFormsAdminTranslations, localizeAdminSchema, useUnsavedChanges, useCustomiserFrameMode,
  AdminWorkspace, AdminListTable, AdminListEmpty, AdminListFilters, AdminListBottomControls,
  AdminListPagination, AdminListPrimaryAction, AdminListPrimaryLine,
  AdminListRowActions, AdminListSearch, AdminListStatus, AdminListToolbar,
} satisfies FormsHostContract);

function useFormsTranslator(locale: string, fallback: ReturnType<FormsHostContract['useAdminTranslations']>) {
  const catalog = useLanguageCatalog(locale, { textDomain: 'forms', enabled: locale !== 'en' });
  return useMemo(() => {
    const own = messageTranslator(catalog.data);
    return ((message, values, options) => {
      const source = options?.plural !== undefined && options.count !== undefined ? `${message}\0${options.plural}` : message;
      const key = options?.context ? `${options.context}\u0004${source}` : source;
      return catalog.data?.messages[key] ? own(message, values, options) : fallback(message, values, options);
    }) as ReturnType<FormsHostContract['useAdminTranslations']>;
  }, [catalog.data, fallback]);
}

function useFormsAdminTranslations() {
  return useFormsTranslator(useAdminLocale(), useAdminTranslations());
}

function useFormsPublicLocalization() {
  const base = usePublicLocalization();
  const translate = useFormsTranslator(base.locale, base.translate);
  return { locale: base.locale, translate };
}

export function FormsHost({ children }: { children: ReactNode }) {
  return <FormsHostProvider value={host}>{children}</FormsHostProvider>;
}
