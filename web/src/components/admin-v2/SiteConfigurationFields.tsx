'use client';

import { type SiteConfigurationInput } from '@alumnicommons/api-client';
import { Input } from '@alumnicommons/ui';
import { ImageIcon } from 'lucide-react';
import Image from 'next/image';
import { PrimaryLanguageSelect, TimeZoneSelect } from './SiteRegionalSelects';
import { SiteURLAliasesEditor } from './SiteURLAliasesEditor';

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

export function SiteConfigurationFields({
  autoFocus = false,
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
  return (
    <>
      <SiteField
        autoFocus={autoFocus}
        disabled={disabled}
        fullWidth
        label="Site name"
        maxLength={160}
        value={value.name}
        onChange={(name) => onChange({ ...value, name })}
      />
      <SiteField
        disabled={disabled}
        fullWidth
        label="Tagline"
        maxLength={240}
        required={false}
        value={value.tagline}
        onChange={(tagline) => onChange({ ...value, tagline })}
      />
      <SiteField
        disabled={disabled}
        email
        label="Administration email"
        maxLength={320}
        required={false}
        value={value.administration_email}
        onChange={(administration_email) => onChange({ ...value, administration_email })}
      />
      <SiteField
        disabled={disabled}
        label="Site phone number"
        maxLength={16}
        placeholder="+8801234567890"
        phone
        required={false}
        value={value.phone}
        onChange={(phone) => onChange({ ...value, phone })}
      />
      <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
        Primary Language
        <PrimaryLanguageSelect
          className="h-11 border border-[var(--border-strong)] bg-white px-3 text-sm sm:h-10"
          disabled={disabled}
          value={value.locale}
          onChange={(locale) => onChange({ ...value, locale })}
        />
      </label>
      <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
        Time Zone
        <TimeZoneSelect
          className="h-11 border border-[var(--border-strong)] bg-white px-3 text-sm sm:h-10"
          disabled={disabled}
          value={value.timezone}
          onChange={(timezone) => onChange({ ...value, timezone })}
        />
      </label>
      {showCanonicalURL && (
        <SiteField
          disabled={disabled}
          fullWidth
          help="Use the full canonical address, including an optional port and path prefix."
          label="Canonical Site URL"
          maxLength={2300}
          placeholder="https://alumni.example.org/community"
          url
          value={value.url}
          onChange={(url) => onChange({ ...value, url })}
        />
      )}
      <SiteURLAliasesEditor
        aliases={value.url_aliases}
        disabled={disabled}
        onChange={(url_aliases) => onChange({ ...value, url_aliases })}
      />
      {status !== undefined && onStatusChange && (
        <SiteStatusSelect
          disabled={disabled}
          rootSite={rootSite}
          value={status}
          onChange={onStatusChange}
        />
      )}
      <SiteField
        disabled={disabled}
        label="Date format"
        maxLength={40}
        value={value.date_format}
        onChange={(date_format) => onChange({ ...value, date_format })}
      />
      <div className="grid gap-1.5 text-sm text-slate-700 sm:col-span-2">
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

function SiteStatusSelect({
  disabled,
  rootSite,
  value,
  onChange,
}: {
  disabled: boolean;
  rootSite: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
      Status
      <select
        className="h-11 border border-[var(--border-strong)] bg-white px-3 text-sm sm:h-10"
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="public">Public</option>
        <option value="private">Private</option>
        <option disabled={rootSite} value="inactive">Inactive</option>
        <option disabled={rootSite} value="archived">Archived</option>
      </select>
      {rootSite && (
        <span className="text-xs font-normal leading-5 text-[var(--text-secondary)]">
          The permanent root Site must remain public or private.
        </span>
      )}
    </label>
  );
}

function SiteField({
  autoFocus = false,
  disabled,
  email = false,
  fullWidth = false,
  help,
  label,
  maxLength,
  placeholder,
  phone = false,
  required = true,
  url = false,
  value,
  onChange,
}: {
  autoFocus?: boolean;
  disabled: boolean;
  email?: boolean;
  fullWidth?: boolean;
  help?: string;
  label: string;
  maxLength: number;
  placeholder?: string;
  phone?: boolean;
  required?: boolean;
  url?: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className={`grid gap-1.5 text-sm font-semibold text-slate-700${fullWidth ? ' sm:col-span-2' : ''}`}>
      {label}
      <Input
        autoFocus={autoFocus}
        autoComplete={email ? 'email' : phone ? 'tel' : url ? 'url' : undefined}
        className="h-11 sm:h-10"
        disabled={disabled}
        inputMode={email ? 'email' : phone ? 'tel' : url ? 'url' : undefined}
        maxLength={maxLength}
        placeholder={placeholder}
        required={required}
        type={email ? 'email' : phone ? 'tel' : 'text'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {help && <span className="text-xs font-normal leading-5 text-[var(--text-secondary)]">{help}</span>}
    </label>
  );
}
