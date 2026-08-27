'use client';

import { type SiteConfigurationInput } from '@platform/api-client';
import { AdminFormControl } from '@platform/ui';
import { text } from '@/lib/text';
import { usePrimaryLanguageOptions, useTimeZoneOptions } from './SiteRegionalSelects';
import { SiteIconControl } from './SiteIconControl';
import { SiteURLAliasesEditor } from './SiteURLAliasesEditor';
import { siteConfigurationFields } from './settingsFieldDefinitions';
import { localizeAdminField, useAdminTranslations } from './adminLocalization';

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
  iconEditable = false,
  iconSettingsURL,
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
  iconEditable?: boolean;
  iconSettingsURL?: string;
  rootSite?: boolean;
  status?: string;
  value: SiteConfigurationInput;
  onChange: (value: SiteConfigurationInput) => void;
  onStatusChange?: (status: string) => void;
}) {
  const __ = useAdminTranslations();
  const languages = usePrimaryLanguageOptions(value.locale);
  const timeZones = useTimeZoneOptions(value.timezone);

  return (
    <>
      <div className="col-span-12 grid grid-cols-12 gap-3">
        {iconURL !== undefined && (
          <div className="col-span-12 sm:col-span-2">
            <SiteIconControl
              disabled={disabled}
              iconAssetID={value.icon_asset_id}
              iconURL={iconURL}
              settingsURL={iconSettingsURL}
              onChange={iconEditable ? (icon_asset_id) => onChange({ ...value, icon_asset_id }) : undefined}
            />
          </div>
        )}
        <div className={`${iconURL !== undefined ? 'col-span-12 sm:col-span-10' : 'col-span-12'} grid grid-cols-12 gap-3`}>
          <AdminFormControl
            disabled={disabled}
            field={localizeAdminField(siteConfigurationFields.name, __)}
            value={value.name}
            onChange={(name) => onChange({ ...value, name: text(name) })}
          />
          <AdminFormControl
            disabled={disabled}
            field={localizeAdminField(siteConfigurationFields.tagline, __)}
            value={value.tagline}
            onChange={(tagline) => onChange({ ...value, tagline: text(tagline) })}
          />
        </div>
      </div>
      <AdminFormControl
        disabled={disabled}
        field={localizeAdminField(siteConfigurationFields.administration_email, __)}
        value={value.administration_email}
        onChange={(administration_email) => onChange({ ...value, administration_email: text(administration_email) })}
      />
      <AdminFormControl
        disabled={disabled}
        field={localizeAdminField(siteConfigurationFields.phone, __)}
        value={value.phone}
        onChange={(phone) => onChange({ ...value, phone: text(phone) })}
      />
      <AdminFormControl
        disabled={disabled || languages.loading}
        field={localizeAdminField(siteConfigurationFields.locale, __)}
        options={languages.options.map((option) => ({ ...option, label: __(option.label) }))}
        value={value.locale}
        onChange={(locale) => onChange({ ...value, locale: text(locale) })}
      />
      <AdminFormControl
        disabled={disabled || timeZones.loading}
        field={localizeAdminField(siteConfigurationFields.timezone, __)}
        options={timeZones.options}
        value={value.timezone}
        onChange={(timezone) => onChange({ ...value, timezone: text(timezone) })}
      />
      {showCanonicalURL && (
        <AdminFormControl
          disabled={disabled}
          field={localizeAdminField(siteConfigurationFields.url, __)}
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
          field={localizeAdminField(rootSite ? rootStatusField() : siteConfigurationFields.status, __)}
          options={(rootSite ? publicStatusOptions : siteStatusOptions).map((option) => ({ ...option, label: __(option.label) }))}
          value={status}
          onChange={(nextStatus) => onStatusChange(text(nextStatus))}
        />
      )}
      <AdminFormControl
        disabled={disabled}
        field={localizeAdminField(siteConfigurationFields.date_format, __)}
        value={value.date_format}
        onChange={(date_format) => onChange({ ...value, date_format: text(date_format) })}
      />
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
