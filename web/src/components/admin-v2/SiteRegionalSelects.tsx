'use client';

import { useActiveLanguages } from '@alumnicommons/api-client';

type RegionalSelectProps = {
  className: string;
  disabled?: boolean;
  id?: string;
  value: string;
  onChange: (value: string) => void;
};

const timeZoneGroups = buildTimeZoneGroups();

export function PrimaryLanguageSelect({
  className,
  disabled = false,
  id,
  value,
  onChange,
}: RegionalSelectProps) {
  const languages = useActiveLanguages({ retry: false });
  const activeLanguages = languages.data ?? [];

  return (
    <select
      className={className}
      disabled={disabled || languages.isLoading}
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {!activeLanguages.some((language) => language.locale === value) && (
        <option value={value}>{value}</option>
      )}
      {activeLanguages.map((language) => (
        <option key={language.package_key} value={language.locale}>
          {language.name}
        </option>
      ))}
    </select>
  );
}

export function TimeZoneSelect({
  className,
  disabled = false,
  id,
  value,
  onChange,
}: RegionalSelectProps) {
  const knownTimeZone = timeZoneGroups.some((group) => group.timeZones.includes(value));

  return (
    <select
      className={className}
      disabled={disabled}
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {!knownTimeZone && value !== 'UTC' && <option value={value}>{timeZoneLabel(value)}</option>}
      <option value="UTC">UTC</option>
      {timeZoneGroups.map((group) => (
        <optgroup key={group.name} label={group.name}>
          {group.timeZones.map((timeZone) => (
            <option key={timeZone} value={timeZone}>{timeZoneLabel(timeZone, group.name)}</option>
          ))}
        </optgroup>
      ))}
    </select>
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
