'use client';

import { useActiveLanguages } from '@platform/api-client';
import { AdminFormControl, type FormOption } from '@platform/ui';
import { useEffect, useState } from 'react';
import { text } from '@/lib/text';
import { localizeAdminField, useAdminTranslations } from './adminLocalization';
import { siteConfigurationFields } from './settingsFieldDefinitions';

type RegionalSelectProps = {
  className: string;
  disabled?: boolean;
  id?: string;
  value: string;
  onChange: (value: string) => void;
};

export function usePrimaryLanguageOptions(currentLocale: string): {
  loading: boolean;
  options: readonly FormOption[];
} {
  const languages = useActiveLanguages({ retry: false });
  const options = (languages.data ?? []).map((language) => ({
    label: language.name,
    value: language.locale,
  }));
  return {
    loading: languages.isLoading,
    options: options.some((option) => option.value === currentLocale)
      ? options
      : [{ label: currentLocale, value: currentLocale }, ...options],
  };
}

export function useTimeZoneOptions(currentTimeZone: string): {
  loading: boolean;
  options: readonly FormOption[];
} {
  const [catalogReady, setCatalogReady] = useState(false);

  useEffect(() => setCatalogReady(true), []);

  return {
    loading: !catalogReady,
    options: timeZoneOptions(currentTimeZone, catalogReady),
  };
}

export function timeZoneOptions(currentTimeZone: string, includeCatalog = true): readonly FormOption[] {
  const options: FormOption[] = [{ label: 'UTC', value: 'UTC' }];
  if (includeCatalog) {
    for (const group of buildTimeZoneGroups()) {
      for (const timeZone of group.timeZones) {
        options.push({
          label: `${group.name} — ${timeZoneLabel(timeZone, group.name)}`,
          value: timeZone,
        });
      }
    }
  }
  return currentTimeZone === 'UTC' || options.some((option) => option.value === currentTimeZone)
    ? options
    : [{ label: timeZoneLabel(currentTimeZone), value: currentTimeZone }, ...options];
}

export function PrimaryLanguageSelect({
  disabled = false,
  value,
  onChange,
}: RegionalSelectProps) {
  const __ = useAdminTranslations();
  const languages = usePrimaryLanguageOptions(value);
  return (
    <AdminFormControl
      disabled={disabled || languages.loading}
      field={labelHidden(localizeAdminField(siteConfigurationFields.locale, __))}
      options={languages.options}
      value={value}
      onChange={(locale) => onChange(text(locale))}
    />
  );
}

export function TimeZoneSelect({
  disabled = false,
  value,
  onChange,
}: RegionalSelectProps) {
  const __ = useAdminTranslations();
  const timeZones = useTimeZoneOptions(value);
  return (
    <AdminFormControl
      disabled={disabled || timeZones.loading}
      field={labelHidden(localizeAdminField(siteConfigurationFields.timezone, __))}
      options={timeZones.options}
      value={value}
      onChange={(timezone) => onChange(text(timezone))}
    />
  );
}

function buildTimeZoneGroups(): Array<{ name: string; timeZones: string[] }> {
  const groups = new Map<string, string[]>();
  if (typeof Intl.supportedValuesOf !== 'function') return [];
  for (const timeZone of Intl.supportedValuesOf('timeZone')) {
    const separator = timeZone.indexOf('/');
    const group = separator === -1 ? 'Other' : timeZone.slice(0, separator);
    const values = groups.get(group) ?? [];
    values.push(timeZone);
    groups.set(group, values);
  }
  return [...groups].map(([name, timeZones]) => ({ name, timeZones }));
}

function timeZoneLabel(timeZone: string, group?: string): string {
  if (timeZone === 'UTC') return 'UTC';
  const localName = group ? timeZone.slice(group.length + 1) : timeZone;
  return localName.replaceAll('_', ' ').replaceAll('/', ' — ');
}

function labelHidden(field: typeof siteConfigurationFields.locale) {
  return {
    ...field,
    general: { ...field.general, label_visibility: 'hidden' as const, width: 12 as const },
  };
}
