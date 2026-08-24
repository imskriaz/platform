'use client';

import { type SiteConfigurationInput } from '@alumnicommons/api-client';
import { AdminFormControl } from '@alumnicommons/ui';
import { ImageIcon } from 'lucide-react';
import Image from 'next/image';
import { timeZoneOptions, usePrimaryLanguageOptions } from './SiteRegionalSelects';
import { SiteURLAliasesEditor } from './SiteURLAliasesEditor';
import { siteConfigurationFields } from './settingsFieldDefinitions';

export const initialSiteConfiguration: SiteConfigurationInput = {
  name: '',
  url: '',
  url_aliases: [],
  tagline: '',
  administration_email: '',
  phone: '',
  status: 'private',
  locale: 'en',
  timezone: 'UTC',
  date_format: 'F j, Y',
  icon_asset_id: null,
};

const publicStatusOptions = [
  { label: 'Public', value: 'public' },
  { label: 'Private', value: 'private' },
] as const;

const siteStatusOptions = [
  ...publicStatusOptions,
  { label: 'Inactive', value: 'inactive' },
  { label: 'Archived', value: 'archived' },
] as const;

export function SiteConfigurationFields({
  disabled = false,
  showCanonicalURL = true,
  iconURL,
  rootSite = false,
  status,
  value,
  onChange,
  onStatusChange,
}: {
  autoFocus?: boolean;
  disabled?: boolean;
  showCanonicalURL?: boolean;
  iconURL?: string | null;
  rootSite?: boolean;
  status?: string;
  value: SiteConfigurationInput;
  onChange: (value: SiteConfigurationInput) => void;
  onStatusChange?: (status: string) => void;
}) {
  const languages = usePrimaryLanguageOptions(value.locale);

  return (
    <>
      <AdminFormControl
        disabled={disabled}
        field={siteConfigurationFields.name}
        value={value.name}
        onChange={(name) => onChange({ ...value, name: text(name) })}
      />
      <AdminFormControl
        disabled={disabled}
        field={siteConfigurationFields.tagline}
        value={value.tagline}
        onChange={(tagline) => onChange({ ...value, tagline: text(tagline) })}
      />
      <AdminFormControl
        disabled={disabled}
        field={siteConfigurationFields.administration_email}
        value={value.administration_email}
        onChange={(administration_email) => onChange({ ...value, administration_email: text(administration_email) })}
      />
      <AdminFormControl
        disabled={disabled}
        field={siteConfigurationFields.phone}
        value={value.phone}
        onChange={(phone) => onChange({ ...value, phone: text(phone) })}
      />
      <AdminFormControl
        disabled={disabled || languages.loading}
        field={siteConfigurationFields.locale}
        options={languages.options}
        value={value.locale}
        onChange={(locale) => onChange({ ...value, locale: text(locale) })}
      />
      <AdminFormControl
        disabled={disabled}
        field={siteConfigurationFields.timezone}
        options={timeZoneOptions(value.timezone)}
        value={value.timezone}
        onChange={(timezone) => onChange({ ...value, timezone: text(timezone) })}
      />
      {showCanonicalURL && (
        <AdminFormControl
          disabled={disabled}
          field={siteConfigurationFields.url}
          value={value.url}
          onChange={(url) => onChange({ ...value, url: text(url) })}
        />
      )}
      <SiteURLAliasesEditor
        aliases={value.url_aliases}
        disabled={disabled}
        onChange={(url_aliases) => onChange({ ...value, url_aliases })}
      />
      {status !== undefined && onStatusChange && (
        <AdminFormControl
          disabled={disabled}
          field={rootSite ? rootStatusField() : siteConfigurationFields.status}
          options={rootSite ? publicStatusOptions : siteStatusOptions}
          value={status}
          onChange={(nextStatus) => onStatusChange(text(nextStatus))}
        />
      )}
      <AdminFormControl
        disabled={disabled}
        field={siteConfigurationFields.date_format}
        value={value.date_format}
        onChange={(date_format) => onChange({ ...value, date_format: text(date_format) })}
      />
      <div className="col-span-12 grid gap-1.5 text-sm text-slate-700">
        <span className="font-semibold">Site Icon</span>
        <div className="flex items-center gap-3 border border-[var(--border)] bg-[var(--surface-2)] p-3">
          <span className="grid size-12 shrink-0 place-items-center overflow-hidden border border-[var(--border-strong)] bg-white">
            {iconURL ? (
              <Image unoptimized alt="Current Site Icon" className="size-full object-cover" height={48} src={iconURL} width={48} />
            ) : (
              <ImageIcon aria-hidden="true" className="text-slate-400" size={20} />
            )}
          </span>
          <p className="text-xs font-normal leading-5 text-[var(--text-secondary)]">
            {iconURL
              ? 'The current Site Icon is also used as this Site’s favicon. A Network’s icon is derived from its root Site Icon. Change it from this Site’s Settings and Media Library.'
              : 'Choose the Site Icon from this Site’s Settings after creation. It becomes the Site favicon, and a Network’s icon is derived from its root Site Icon.'}
          </p>
        </div>
      </div>
    </>
  );
}

function rootStatusField() {
  return {
    ...siteConfigurationFields.status,
    general: {
      ...siteConfigurationFields.status.general,
      description: 'The permanent root Site must remain public or private.',
    },
  };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
