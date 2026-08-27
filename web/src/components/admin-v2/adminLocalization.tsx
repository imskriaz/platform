'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { FieldDefinition, FieldGroupDefinition, FieldSchemaDefinition } from '@platform/field';

type MessageValues = Readonly<Record<string, string | number>>;
type AdminTranslator = (message: string, values?: MessageValues) => string;

type AdminLocalization = Readonly<{ locale: string; translate: AdminTranslator }>;
const defaultTranslator: AdminTranslator = (message, values) => interpolate(message, values);
const AdminLocalizationContext = createContext<AdminLocalization>({ locale: 'en', translate: defaultTranslator });

export function AdminLocalizationProvider({
  children,
  locale,
  messages,
}: {
  children: ReactNode;
  locale: string;
  messages?: Readonly<Record<string, string>>;
}) {
  const value = useMemo<AdminLocalization>(
    () => ({ locale, translate: adminTranslator(locale, messages) }),
    [locale, messages],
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
  messages: Readonly<Record<string, string>> = {},
): AdminTranslator {
  return (message, values) => interpolate(messages?.[message] ?? message, values);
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

function interpolate(message: string, values?: MessageValues): string {
  if (!values) return message;
  return message.replace(/\{([a-z][a-z0-9_]*)\}/giu, (match, key: string) => (
    Object.hasOwn(values, key) ? String(values[key]) : match
  ));
}

