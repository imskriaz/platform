'use client';

import { type SiteConfigurationInput } from '@platform/api-client';
import { AdminFormControl, Tabs, TabsContent, TabsList, TabsTrigger } from '@platform/ui';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useSearchParams } from 'react-router';
import { usedSiteAddress } from './SiteAddressModel';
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
  url_redirects: [],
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
  autoFocus = false,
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
  const [query, setQuery] = useSearchParams();
  const [tab, setTab] = useState<'general' | 'address'>(query.get('site-section') === 'address' ? 'address' : 'general');
  const container = useRef<HTMLDivElement>(null);
  // Capture once: edits cannot unlock the address carrying this session.
  const [protectedURL] = useState(() => typeof window === 'undefined' ? undefined : usedSiteAddress(value, window.location.href));
  useEffect(() => { setTab(query.get('site-section') === 'address' ? 'address' : 'general'); }, [query]);
  useEffect(() => {
    if (autoFocus) container.current?.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden]) input:not(:disabled)')?.focus();
  }, [autoFocus]);
  const selectTab = (next: string) => {
    const selected = next === 'address' ? 'address' : 'general';
    setTab(selected);
    setQuery((current) => {
      const updated = new URLSearchParams(current);
      if (selected === 'general') updated.delete('site-section');
      else updated.set('site-section', selected);
      return updated;
    });
  };

  return (
    <div ref={container} className="col-span-12 min-w-0" onInvalidCapture={(event) => {
      const control = event.target as HTMLInputElement;
      const panel = control.closest('[role="tabpanel"]');
      if (panel?.hasAttribute('hidden')) {
        event.preventDefault();
        const selected = panel?.getAttribute('data-site-section') === 'address' ? 'address' : 'general';
        flushSync(() => setTab(selected));
        selectTab(selected);
        control.focus();
        control.reportValidity();
      }
    }}>
      <Tabs value={tab} onValueChange={selectTab}>
        <TabsList aria-label={__('Site settings sections')}>
          <TabsTrigger value="general">{__('General')}</TabsTrigger>
          <TabsTrigger value="address">{__('Address')}</TabsTrigger>
        </TabsList>
        <TabsContent forceMount value="general" data-site-section="general" className={tab === 'general' ? 'grid grid-cols-12 gap-3 pt-4' : 'hidden'}>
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
              <AdminFormControl disabled={disabled} field={localizeAdminField(siteConfigurationFields.name, __)} value={value.name} onChange={(name) => onChange({ ...value, name: text(name) })} />
              <AdminFormControl disabled={disabled} field={localizeAdminField(siteConfigurationFields.tagline, __)} value={value.tagline} onChange={(tagline) => onChange({ ...value, tagline: text(tagline) })} />
            </div>
          </div>
          <AdminFormControl disabled={disabled} field={localizeAdminField(siteConfigurationFields.administration_email, __)} value={value.administration_email} onChange={(administration_email) => onChange({ ...value, administration_email: text(administration_email) })} />
          <AdminFormControl disabled={disabled} field={localizeAdminField(siteConfigurationFields.phone, __)} value={value.phone} onChange={(phone) => onChange({ ...value, phone: text(phone) })} />
          <AdminFormControl disabled={disabled || languages.loading} field={localizeAdminField(siteConfigurationFields.locale, __)} options={languages.options.map((option) => ({ ...option, label: __(option.label) }))} value={value.locale} onChange={(locale) => onChange({ ...value, locale: text(locale) })} />
          <AdminFormControl disabled={disabled || timeZones.loading} field={localizeAdminField(siteConfigurationFields.timezone, __)} options={timeZones.options} value={value.timezone} onChange={(timezone) => onChange({ ...value, timezone: text(timezone) })} />
          {status !== undefined && onStatusChange && <AdminFormControl disabled={disabled} field={localizeAdminField(rootSite ? rootStatusField() : siteConfigurationFields.status, __)} options={(rootSite ? publicStatusOptions : siteStatusOptions).map((option) => ({ ...option, label: __(option.label) }))} value={status} onChange={(nextStatus) => onStatusChange(text(nextStatus))} />}
          <AdminFormControl disabled={disabled} field={localizeAdminField(siteConfigurationFields.date_format, __)} value={value.date_format} onChange={(date_format) => onChange({ ...value, date_format: text(date_format) })} />
        </TabsContent>
        <TabsContent forceMount value="address" data-site-section="address" className={tab === 'address' ? 'grid grid-cols-12 gap-3 pt-4' : 'hidden'}>
          <SiteURLAliasesEditor value={value} protectedURL={protectedURL} primaryEditable={showCanonicalURL} disabled={disabled} onChange={(addresses) => onChange({ ...value, ...addresses })} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function rootStatusField() {
  return {
    ...siteConfigurationFields.status,
    general: {
      ...siteConfigurationFields.status.general,
      description: '',
    },
  };
}
