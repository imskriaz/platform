'use client';

import {
  ApiError,
  type SiteSettings,
  useActiveLanguages,
  useSiteSettings,
  useUpdateSiteSettings,
} from '@alumnicommons/api-client';
import {
  Button,
  ErrorState,
  Input,
} from '@alumnicommons/ui';
import { ImageIcon } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { AssetPickerDialog } from './AssetPickerDialog';
import { useUnsavedChanges } from './useUnsavedChanges';

type DraftSettings = Omit<SiteSettings, 'icon_url'> & { icon_url: string | null };

const dateFormats = [
  { value: 'F j, Y', example: 'August 12, 2026' },
  { value: 'Y-m-d', example: '2026-08-12' },
  { value: 'm/d/Y', example: '08/12/2026' },
  { value: 'd/m/Y', example: '12/08/2026' },
  { value: 'd.m.Y', example: '12.08.2026' },
];

const commonTimezones = [
  'UTC', 'Asia/Dhaka', 'Asia/Kolkata', 'Asia/Karachi', 'Asia/Kathmandu',
  'Asia/Dubai', 'Asia/Singapore', 'Asia/Tokyo', 'Europe/London',
  'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Denver',
  'America/Los_Angeles', 'Australia/Sydney',
];

export function SiteSettingsWorkspace() {
  const settings = useSiteSettings({ retry: false });
  const languages = useActiveLanguages({ retry: false });
  const update = useUpdateSiteSettings();
  const [draft, setDraft] = useState<DraftSettings>();
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const iconButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (settings.data && !draft) {
      setDraft(settings.data);
    }
  }, [draft, settings.data]);

  const dirty = Boolean(
    draft && settings.data && comparable(draft) !== comparable(settings.data),
  );

  useUnsavedChanges(dirty && !update.isPending, 'Discard your unsaved Site settings?');

  if (settings.isLoading || !draft) {
    return (
      <SettingsMain>
        {settings.error ? (
          <ErrorState title="General Settings unavailable" onRetry={() => settings.refetch()} />
        ) : (
          <p className="py-6 text-sm text-[var(--text-secondary)]" aria-live="polite">
            Loading General Settings…
          </p>
        )}
      </SettingsMain>
    );
  }

  return (
    <SettingsMain>
      {update.isSuccess && !dirty && (
        <p className="mb-4 border-l-4 border-emerald-600 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-900" role="status">
          Settings saved.
        </p>
      )}
      {update.error && (
        <p className="mb-4 border-l-4 border-red-600 bg-red-50 px-3 py-2 text-[13px] text-red-900" role="alert">
          {siteSettingsError(update.error)}
        </p>
      )}
      <form
        className="max-w-[900px] text-[13px] text-[var(--text-primary)]"
        aria-busy={update.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (!dirty || update.isPending) return;
          update.mutate({
            site_title: draft.site_title.trim(),
            tagline: draft.tagline.trim(),
            administration_email: draft.administration_email.trim(),
            phone: draft.phone.trim(),
            surface: draft.surface,
            access_mode: draft.access_mode,
            primary_locale: draft.primary_locale,
            timezone: draft.timezone,
            date_format: draft.date_format.trim(),
            icon_asset_id: draft.icon_asset_id,
          }, {
            onSuccess: (saved) => setDraft(saved),
          });
        }}
      >
        <SettingsRow label="Site Title" htmlFor="site-title">
          <Input
            id="site-title"
            className="h-10 w-full max-w-[350px] rounded-[2px] text-[13px]"
            maxLength={160}
            required
            value={draft.site_title}
            onChange={(event) => changeDraft(setDraft, draft, { site_title: event.target.value }, update.reset)}
          />
        </SettingsRow>

        <SettingsRow label="Tagline" htmlFor="site-tagline">
          <Input
            id="site-tagline"
            className="h-10 w-full max-w-[350px] rounded-[2px] text-[13px]"
            maxLength={240}
            value={draft.tagline}
            onChange={(event) => changeDraft(setDraft, draft, { tagline: event.target.value }, update.reset)}
          />
          <HelpText>In a few words, explain what this Site is about.</HelpText>
        </SettingsRow>

        <SettingsRow label="Site Icon">
          <div className="flex items-center gap-3">
            <span className="grid size-16 shrink-0 place-items-center overflow-hidden border border-[var(--border-strong)] bg-white sm:size-20">
              {draft.icon_url ? (
                <Image unoptimized src={draft.icon_url} alt="Current Site icon" width={80} height={80} className="size-full object-cover" />
              ) : (
                <ImageIcon aria-hidden="true" className="size-7 text-slate-400" />
              )}
            </span>
            <div className="flex flex-wrap gap-2">
              <Button ref={iconButtonRef} type="button" variant="outline" size="sm" className="h-10 rounded-[2px]" onClick={() => setIconPickerOpen(true)}>
                {draft.icon_asset_id ? 'Change Site Icon' : 'Choose Site Icon'}
              </Button>
              {draft.icon_asset_id && (
                <Button type="button" variant="outline" size="sm" className="h-10 rounded-[2px] text-red-700" onClick={() => changeDraft(setDraft, draft, { icon_asset_id: null, icon_url: null }, update.reset)}>
                  Remove Site Icon
                </Button>
              )}
            </div>
          </div>
          <HelpText>The Site Icon becomes this Site&apos;s favicon. A Network&apos;s icon is derived from its root Site Icon. Choose a square image from this Site&apos;s Media Library.</HelpText>
        </SettingsRow>

        <SettingsRow label="Administration Email Address" htmlFor="administration-email">
          <Input
            id="administration-email"
            className="h-10 w-full max-w-[350px] rounded-[2px] text-[13px]"
            type="email"
            maxLength={320}
            value={draft.administration_email}
            onChange={(event) => changeDraft(setDraft, draft, { administration_email: event.target.value }, update.reset)}
          />
          <HelpText>This address is used for Site administration notices.</HelpText>
        </SettingsRow>

        <SettingsRow label="Site Phone Number" htmlFor="site-phone">
          <Input
            id="site-phone"
            className="h-10 w-full max-w-[350px] rounded-[2px] text-[13px]"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={16}
            placeholder="+8801234567890"
            value={draft.phone}
            onChange={(event) => changeDraft(setDraft, draft, { phone: event.target.value }, update.reset)}
          />
          <HelpText>Optional. Use international format, beginning with + and the country code.</HelpText>
        </SettingsRow>

        <SettingsRow label="Site Experience" htmlFor="site-surface">
          <select
            id="site-surface"
            className="h-10 w-full max-w-[350px] rounded-[2px] border border-[var(--border-strong)] bg-white px-2 text-[13px]"
            value={draft.surface}
            onChange={(event) => changeDraft(setDraft, draft, { surface: event.target.value as DraftSettings['surface'] }, update.reset)}
          >
            <option value="member">Member community</option>
            <option value="website">Public website</option>
          </select>
          <HelpText>Controls the navigation and homepage experience. It does not control who may open the Site.</HelpText>
        </SettingsRow>

        <SettingsRow label="Site Access" htmlFor="site-access-mode">
          <select
            id="site-access-mode"
            className="h-10 w-full max-w-[350px] rounded-[2px] border border-[var(--border-strong)] bg-white px-2 text-[13px]"
            value={draft.access_mode}
            onChange={(event) => changeDraft(setDraft, draft, { access_mode: event.target.value as DraftSettings['access_mode'] }, update.reset)}
          >
            <option value="private">Private — sign-in required</option>
            <option value="public">Public — anyone can view</option>
          </select>
          <HelpText>Private Sites require an active member session before pages or public API resources are shown.</HelpText>
        </SettingsRow>

        <SettingsRow label="Primary Language" htmlFor="site-language">
          <select
            id="site-language"
            className="h-10 w-[262px] rounded-[2px] border border-[var(--border-strong)] bg-white px-2 text-[13px]"
            value={draft.primary_locale}
            onChange={(event) => changeDraft(setDraft, draft, { primary_locale: event.target.value }, update.reset)}
          >
            {!languages.data?.some((language) => language.locale === draft.primary_locale) && (
              <option value={draft.primary_locale}>{draft.primary_locale}</option>
            )}
            {languages.data?.map((language) => <option key={language.package_key} value={language.locale}>{language.name}</option>)}
          </select>
          <HelpText>The primary language uses addresses without a language prefix. Other languages use their ISO path, such as <code>/bn/</code> for Bangla.</HelpText>
        </SettingsRow>

        <SettingsRow label="Timezone" htmlFor="site-timezone">
          <select
            id="site-timezone"
            className="h-10 w-[220px] rounded-[2px] border border-[var(--border-strong)] bg-white px-2 text-[13px]"
            value={draft.timezone}
            onChange={(event) => changeDraft(setDraft, draft, { timezone: event.target.value }, update.reset)}
          >
            {!commonTimezones.includes(draft.timezone) && <option value={draft.timezone}>{draft.timezone}</option>}
            {commonTimezones.map((timezone) => <option key={timezone} value={timezone}>{timezoneLabel(timezone)}</option>)}
          </select>
          <HelpText>Choose a city in the same timezone as this Site.</HelpText>
        </SettingsRow>

        <SettingsRow label="Date Format">
          <fieldset className="grid gap-2">
            <legend className="sr-only">Date Format</legend>
            {dateFormats.map((format) => (
              <label key={format.value} className="flex min-h-7 items-center gap-2">
                <input type="radio" name="date-format" value={format.value} checked={draft.date_format === format.value} onChange={() => changeDraft(setDraft, draft, { date_format: format.value }, update.reset)} />
                <span>{format.example}</span>
                <code className="bg-slate-200 px-1 text-[12px]">{format.value}</code>
              </label>
            ))}
            <label className="flex min-h-8 flex-wrap items-center gap-2">
              <input type="radio" name="date-format" checked={!dateFormats.some((format) => format.value === draft.date_format)} onChange={() => changeDraft(setDraft, draft, { date_format: 'F j, Y' }, update.reset)} />
              <span>Custom:</span>
              <Input
                aria-label="Custom date format"
                className="h-8 w-28 rounded-none px-2 text-[13px]"
                maxLength={40}
                value={draft.date_format}
                onChange={(event) => changeDraft(setDraft, draft, { date_format: event.target.value }, update.reset)}
              />
            </label>
          </fieldset>
        </SettingsRow>

        <div className="mt-5 flex items-center gap-3 border-t border-[var(--border)] pt-4 sm:ml-[220px]">
          <Button type="submit" size="sm" className="h-10 rounded-[2px]" disabled={!dirty || update.isPending}>
            {update.isPending ? 'Saving…' : 'Save Changes'}
          </Button>
          {dirty && !update.isPending && (
            <button type="button" className="min-h-9 px-2 text-[var(--teal-700)] hover:underline" onClick={() => { setDraft(settings.data); update.reset(); }}>
              Discard changes
            </button>
          )}
        </div>
      </form>

      <AssetPickerDialog
        open={iconPickerOpen}
        selectedID={draft.icon_asset_id}
        triggerRef={iconButtonRef}
        title="Choose a Site Icon"
        description="Upload a new image or choose one from this Site's Media Library."
        selectLabel="Use as Site Icon"
        crop={{ aspectRatio: 1, outputWidth: 512, outputHeight: 512 }}
        onClose={() => setIconPickerOpen(false)}
        onSelect={(asset) => {
          changeDraft(setDraft, draft, { icon_asset_id: asset.id, icon_url: asset.content_url }, update.reset);
          setIconPickerOpen(false);
        }}
      />
    </SettingsMain>
  );
}

function SettingsMain({ children }: { children: React.ReactNode }) {
  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help="General Settings control the current Site identity, administration contact, language, timezone, and date display." />
      <AdminPageHeader title="General Settings" />
      {children}
    </main>
  );
}

function SettingsRow({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  const content = <span className="font-semibold leading-5">{label}</span>;
  return (
    <div className="grid gap-1 border-b border-slate-200 py-3 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-5 sm:border-0 sm:py-[15px]">
      {htmlFor ? <label htmlFor={htmlFor}>{content}</label> : <div>{content}</div>}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function HelpText({ children }: { children: React.ReactNode }) {
  return <p className="mt-1 max-w-3xl leading-5 text-[var(--text-secondary)]">{children}</p>;
}

function comparable(settings: DraftSettings | SiteSettings): string {
  return JSON.stringify({
    site_title: settings.site_title,
    tagline: settings.tagline,
    administration_email: settings.administration_email,
    phone: settings.phone,
    surface: settings.surface,
    access_mode: settings.access_mode,
    primary_locale: settings.primary_locale,
    timezone: settings.timezone,
    date_format: settings.date_format,
    icon_asset_id: settings.icon_asset_id,
  });
}

function changeDraft(
  setDraft: React.Dispatch<React.SetStateAction<DraftSettings | undefined>>,
  draft: DraftSettings,
  change: Partial<DraftSettings>,
  reset: () => void,
) {
  setDraft({ ...draft, ...change });
  reset();
}

function timezoneLabel(timezone: string): string {
  if (timezone === 'UTC') return 'UTC';
  return timezone.replaceAll('_', ' ').replace('/', ' — ');
}

function siteSettingsError(error: unknown): string {
  if (error instanceof ApiError && error.status === 403) {
    return 'Your access changed before these settings could be saved.';
  }
  if (error instanceof ApiError && error.status === 400) {
    return 'Check the highlighted values and choose an active image from this Site.';
  }
  return 'Settings could not be saved. Try again.';
}
