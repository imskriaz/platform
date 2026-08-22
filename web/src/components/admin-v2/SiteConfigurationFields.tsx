'use client';

import { type SiteConfigurationInput } from '@alumnicommons/api-client';
import { Input } from '@alumnicommons/ui';
import { ImageIcon } from 'lucide-react';
import Image from 'next/image';
import { SiteURLAliasesEditor } from './SiteURLAliasesEditor';

export const initialSiteConfiguration: SiteConfigurationInput = {
  name: '',
  url: '',
  url_aliases: [],
  tagline: '',
  administration_email: '',
  phone: '',
  surface: 'member',
  access_mode: 'private',
  locale: 'en',
  timezone: 'UTC',
  date_format: 'F j, Y',
  icon_asset_id: null,
};

export function SiteConfigurationFields({
  autoFocus = false,
  disabled = false,
  iconURL,
  value,
  onChange,
}: {
  autoFocus?: boolean;
  disabled?: boolean;
  iconURL?: string | null;
  value: SiteConfigurationInput;
  onChange: (value: SiteConfigurationInput) => void;
}) {
  return (
    <>
      <SiteField
        autoFocus={autoFocus}
        disabled={disabled}
        label="Site name"
        maxLength={160}
        value={value.name}
        onChange={(name) => onChange({ ...value, name })}
      />
      <SiteField
        disabled={disabled}
        label="Site language"
        maxLength={20}
        value={value.locale}
        onChange={(locale) => onChange({ ...value, locale })}
      />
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
      <SiteURLAliasesEditor
        aliases={value.url_aliases}
        disabled={disabled}
        onChange={(url_aliases) => onChange({ ...value, url_aliases })}
      />
      <SiteField
        disabled={disabled}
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
      <SiteSelect
        disabled={disabled}
        help="Controls the navigation and homepage experience."
        label="Site experience"
        value={value.surface}
        options={[['member', 'Member community'], ['website', 'Public website']]}
        onChange={(surface) => onChange({ ...value, surface: surface as SiteConfigurationInput['surface'] })}
      />
      <SiteSelect
        disabled={disabled}
        help="Private Sites require sign-in before showing Site pages and public API resources."
        label="Site access"
        value={value.access_mode}
        options={[['private', 'Private — sign-in required'], ['public', 'Public — anyone can view']]}
        onChange={(access_mode) => onChange({ ...value, access_mode: access_mode as SiteConfigurationInput['access_mode'] })}
      />
      <SiteField
        disabled={disabled}
        label="Timezone"
        maxLength={64}
        value={value.timezone}
        onChange={(timezone) => onChange({ ...value, timezone })}
      />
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

function SiteSelect({
  disabled,
  help,
  label,
  options,
  value,
  onChange,
}: {
  disabled: boolean;
  help: string;
  label: string;
  options: ReadonlyArray<readonly [string, string]>;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
      {label}
      <select
        className="h-11 border border-[var(--border-strong)] bg-white px-3 text-sm sm:h-10"
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>{optionLabel}</option>
        ))}
      </select>
      <span className="text-xs font-normal leading-5 text-[var(--text-secondary)]">{help}</span>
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
