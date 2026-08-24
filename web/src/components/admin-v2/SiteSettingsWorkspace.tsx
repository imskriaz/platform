'use client';

import {
  ApiError,
  type SiteSettings,
  useSiteSettings,
  useUpdateSiteSettings,
} from '@alumnicommons/api-client';
import {
  AdminFormControl,
  Button,
  ErrorState,
} from '@alumnicommons/ui';
import { ImageIcon } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { AssetPickerDialog } from './AssetPickerDialog';
import { timeZoneOptions, usePrimaryLanguageOptions } from './SiteRegionalSelects';
import { siteSettingsFields } from './settingsFieldDefinitions';
import { useUnsavedChanges } from './useUnsavedChanges';

type DraftSettings = Omit<SiteSettings, 'icon_url'> & { icon_url: string | null };

export function SiteSettingsWorkspace() {
  const settings = useSiteSettings({ retry: false });
  const update = useUpdateSiteSettings();
  const [draft, setDraft] = useState<DraftSettings>();
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const iconButtonRef = useRef<HTMLButtonElement>(null);
  const languages = usePrimaryLanguageOptions(draft?.primary_locale ?? 'en');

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
        className="grid max-w-[900px] grid-cols-12 gap-3 text-[13px] text-[var(--text-primary)]"
        aria-busy={update.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (!dirty || update.isPending) return;
          update.mutate({
            site_title: draft.site_title.trim(),
            tagline: draft.tagline.trim(),
            administration_email: draft.administration_email.trim(),
            phone: draft.phone.trim(),
            status: draft.status,
            primary_locale: draft.primary_locale,
            timezone: draft.timezone,
            date_format: draft.date_format.trim(),
            icon_asset_id: draft.icon_asset_id,
          }, {
            onSuccess: (saved) => setDraft(saved),
          });
        }}
      >
        <AdminFormControl
          field={siteSettingsFields.site_title}
          value={draft.site_title}
          onChange={(siteTitle) => changeDraft(setDraft, draft, { site_title: text(siteTitle) }, update.reset)}
        />
        <AdminFormControl
          field={siteSettingsFields.tagline}
          value={draft.tagline}
          onChange={(tagline) => changeDraft(setDraft, draft, { tagline: text(tagline) }, update.reset)}
        />

        <div className="col-span-12 grid gap-1.5">
          <span className="text-[13px] font-medium text-[var(--text-primary)]">Site Icon</span>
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
          <p className="mt-1 max-w-3xl text-xs leading-5 text-[var(--text-secondary)]">The Site Icon becomes this Site&apos;s favicon. A Network&apos;s icon is derived from its root Site Icon. Choose a square image from this Site&apos;s Media Library.</p>
        </div>

        <AdminFormControl
          field={siteSettingsFields.administration_email}
          value={draft.administration_email}
          onChange={(administrationEmail) => changeDraft(setDraft, draft, { administration_email: text(administrationEmail) }, update.reset)}
        />
        <AdminFormControl
          field={siteSettingsFields.phone}
          value={draft.phone}
          onChange={(phone) => changeDraft(setDraft, draft, { phone: text(phone) }, update.reset)}
        />
        <AdminFormControl
          field={siteSettingsFields.status}
          options={[{ label: 'Public', value: 'public' }, { label: 'Private', value: 'private' }]}
          value={draft.status}
          onChange={(status) => changeDraft(setDraft, draft, { status: text(status) as DraftSettings['status'] }, update.reset)}
        />
        <AdminFormControl
          disabled={languages.loading}
          field={siteSettingsFields.primary_locale}
          options={languages.options}
          value={draft.primary_locale}
          onChange={(primaryLocale) => changeDraft(setDraft, draft, { primary_locale: text(primaryLocale) }, update.reset)}
        />
        <AdminFormControl
          field={siteSettingsFields.timezone}
          options={timeZoneOptions(draft.timezone)}
          value={draft.timezone}
          onChange={(timezone) => changeDraft(setDraft, draft, { timezone: text(timezone) }, update.reset)}
        />
        <AdminFormControl
          field={siteSettingsFields.date_format}
          value={draft.date_format}
          onChange={(dateFormat) => changeDraft(setDraft, draft, { date_format: text(dateFormat) }, update.reset)}
        />

        <div className="col-span-12 mt-2 flex items-center gap-3 border-t border-[var(--border)] pt-4">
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

function comparable(settings: DraftSettings | SiteSettings): string {
  return JSON.stringify({
    site_title: settings.site_title,
    tagline: settings.tagline,
    administration_email: settings.administration_email,
    phone: settings.phone,
    status: settings.status,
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

function siteSettingsError(error: unknown): string {
  if (error instanceof ApiError && error.status === 403) {
    return 'Your access changed before these settings could be saved.';
  }
  if (error instanceof ApiError && error.status === 400) {
    return 'Check the highlighted values and choose an active image from this Site.';
  }
  return 'Settings could not be saved. Try again.';
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
