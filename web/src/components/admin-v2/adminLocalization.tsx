'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { FieldDefinition, FieldGroupDefinition, FieldSchemaDefinition } from '@platform/field';
import type { LanguageMessageCatalog } from '@platform/api-client';
import { messageTranslator, type MessageTranslator } from '@/lib/messageTranslator';

type AdminTranslator = MessageTranslator;

type AdminLocalization = Readonly<{ locale: string; translate: AdminTranslator }>;
const defaultTranslator: AdminTranslator = messageTranslator();
const AdminLocalizationContext = createContext<AdminLocalization>({ locale: 'en', translate: defaultTranslator });

export function AdminLocalizationProvider({
  children,
  locale,
  catalog,
}: {
  children: ReactNode;
  locale: string;
  catalog?: LanguageMessageCatalog;
}) {
  const value = useMemo<AdminLocalization>(
    () => ({ locale, translate: adminTranslator(locale, catalog) }),
    [locale, catalog],
  );
  return <AdminLocalizationContext.Provider value={value}>{children}</AdminLocalizationContext.Provider>;
}

export function useAdminTranslations(): AdminTranslator {
  return useContext(AdminLocalizationContext).translate;
}

export function useAdminLocale(): string {
  return useContext(AdminLocalizationContext).locale;
}

export function adminTranslator(
  _locale: string,
  catalog?: LanguageMessageCatalog,
): AdminTranslator {
  return messageTranslator(catalog);
}

export function localizeAdminField(
  field: FieldDefinition,
  translate: AdminTranslator,
): FieldDefinition {
  return {
    ...field,
    general: {
      ...field.general,
      label: translate(field.general.label),
      description: translate(field.general.description),
      placeholder: field.general.placeholder
        ? translate(field.general.placeholder)
        : field.field_type === 'select'
          ? translate('Select an option')
          : '',
    },
  };
}

export function localizeAdminSchema(
  schema: FieldSchemaDefinition,
  translate: AdminTranslator,
): FieldSchemaDefinition {
  const localizeGroup = (group: FieldGroupDefinition): FieldGroupDefinition => ({
    ...group,
    label: translate(group.label),
    description: translate(group.description),
    groups: group.groups.map(localizeGroup),
    fields: group.fields.map((field) => {
      const localized = localizeAdminField(field, translate);
      return localized.options?.type === 'entries' && localized.options.entries
        ? {
            ...localized,
            options: {
              ...localized.options,
              entries: localized.options.entries.map((entry) => ({ ...entry, label: translate(entry.label) })),
            },
          }
        : localized;
    }),
  });
  return { ...schema, groups: schema.groups.map(localizeGroup) };
}
