'use client';

import { useActiveLanguages } from '@alumnicommons/api-client';
import { AdminFormControl, type FormOption } from '@alumnicommons/ui';
import { siteConfigurationFields } from './settingsFieldDefinitions';

type RegionalSelectProps = {
  className: string;
  disabled?: boolean;
  id?: string;
  value: string;
  onChange: (value: string) => void;
};

const timeZoneGroups = buildTimeZoneGroups();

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

export function timeZoneOptions(currentTimeZone: string): readonly FormOption[] {
  const options: FormOption[] = [{ label: 'UTC', value: 'UTC' }];
  for (const group of timeZoneGroups) {
    for (const timeZone of group.timeZones) {
      options.push({
        label: `${group.name} — ${timeZoneLabel(timeZone, group.name)}`,
        value: timeZone,
      });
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
  const languages = usePrimaryLanguageOptions(value);
  return (
    <AdminFormControl
      disabled={disabled || languages.loading}
      field={labelHidden(siteConfigurationFields.locale)}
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
  return (
    <AdminFormControl
      disabled={disabled}
      field={labelHidden(siteConfigurationFields.timezone)}
      options={timeZoneOptions(value)}
      value={value}
      onChange={(timezone) => onChange(text(timezone))}
    />
  );
}

function buildTimeZoneGroups(): Array<{ name: string; timeZones: string[] }> {
  const groups = new Map<string, string[]>();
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

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
