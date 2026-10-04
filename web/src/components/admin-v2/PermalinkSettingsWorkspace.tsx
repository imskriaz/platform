'use client';

import {
  ApiError,
  type SitePermalinkSettings,
  useAdminEnvironment,
  useSitePermalinkSettings,
  useUpdateSitePermalinkSettings,
} from '@platform/api-client';
import { AdminFormControl, Button, ErrorState } from '@platform/ui';
import { useEffect, useState } from 'react';
import { text } from '@/lib/text';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { permalinkSettingsFields } from './settingsFieldDefinitions';
import { useUnsavedChanges } from './useUnsavedChanges';
import { localizeAdminField, useAdminTranslations } from './adminLocalization';
import { SiteSettingsTabs } from './SiteSettingsTabs';

const presets = [
  { label: 'Plain', structure: '', description: 'Uses the content ID.', example: '?p=123' },
  { label: 'Day and name', structure: '/%year%/%monthnum%/%day%/%postname%/', description: 'Includes the full publication date.', example: '2026/08/14/sample-post/' },
  { label: 'Month and name', structure: '/%year%/%monthnum%/%postname%/', description: 'Includes the publication year and month.', example: '2026/08/sample-post/' },
  { label: 'Numeric', structure: '/archives/%post_id%/', description: 'Uses a short numeric archive address.', example: 'archives/123/' },
  { label: 'Post name', structure: '/%postname%/', description: 'Uses a concise, readable content name.', example: 'sample-post/' },
] as const;

const structureTokens = [
  '%year%', '%monthnum%', '%day%', '%hour%', '%minute%', '%second%',
  '%post_id%', '%postname%', '%category%', '%author%',
] as const;

export function PermalinkSettingsWorkspace() {
  const __ = useAdminTranslations();
  const environment = useAdminEnvironment();
  const settings = useSitePermalinkSettings({ retry: false });
  const update = useUpdateSitePermalinkSettings();
  const [draft, setDraft] = useState<SitePermalinkSettings>();

  useEffect(() => {
    if (settings.data && !draft) setDraft(settings.data);
  }, [draft, settings.data]);

  const dirty = Boolean(draft && settings.data && comparable(draft) !== comparable(settings.data));

  useUnsavedChanges(dirty && !update.isPending, __('Discard your unsaved permalink settings?'));

  if (settings.isLoading || !draft) {
    return (
      <PermalinkMain>
        {settings.error ? (
          <ErrorState title={__('Permalink Settings unavailable')} onRetry={() => settings.refetch()} />
        ) : (
          <p className="py-6 text-sm text-[var(--text-secondary)]" aria-live="polite">{__('Loading Permalink Settings…')}</p>
        )}
      </PermalinkMain>
    );
  }

  const siteURL = environment.data?.site_url?.replace(/\/$/, '') ?? 'https://example.com';

  function change(change: Partial<SitePermalinkSettings>) {
    setDraft((current) => current ? { ...current, ...change } : current);
    update.reset();
  }

  function insertToken(token: string) {
    change({ structure: `${draft!.structure}${token}` });
  }

  return (
    <PermalinkMain>
      {update.isSuccess && !dirty && (
        <p className="mb-4 border-l-4 border-[var(--success-border)] bg-[var(--success-surface)] px-3 py-2 text-[13px] text-[var(--success)]" role="status">{__('Permalink settings saved.')}</p>
      )}
      {update.error && (
        <p className="mb-4 border-l-4 border-[var(--danger-border)] bg-[var(--danger-surface)] px-3 py-2 text-[13px] text-[var(--danger)]" role="alert">{__(permalinkSettingsError(update.error))}</p>
      )}

      <form
        className="grid min-w-0 grid-cols-12 gap-3 text-[13px] text-[var(--text-primary)]"
        aria-busy={update.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (!dirty || update.isPending) return;
          update.mutate({
            revision: draft.revision,
            structure: normalizeStructure(draft.structure),
            category_base: normalizeBase(draft.category_base),
            tag_base: normalizeBase(draft.tag_base),
          }, { onSuccess: (saved) => setDraft(saved) });
        }}
      >
        <AdminFormControl
          field={localizeAdminField(permalinkSettingsFields.structure, __)}
          value={draft.structure}
          onChange={(structure) => change({ structure: text(structure) })}
        />
        <div className="col-span-12 grid gap-2 border border-[var(--border)] bg-[var(--surface)] p-3">
          <div className="flex flex-wrap gap-1.5" aria-label={__('Common permalink structures')}>
            {presets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="min-h-10 border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-[12px] hover:bg-[var(--surface-2)] focus:outline-none focus:ring-2 focus:ring-[var(--teal-600)]"
                title={__(preset.description)}
                onClick={() => change({ structure: preset.structure })}
              >
                {__(preset.label)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5" aria-label={__('Available permalink tokens')}>
            {structureTokens.map((token) => (
              <button key={token} type="button" className="min-h-10 border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-mono text-[12px] text-[var(--link)] hover:bg-[var(--surface-2)] focus:outline-none focus:ring-2 focus:ring-[var(--teal-600)]" onClick={() => insertToken(token)}>{token}</button>
            ))}
          </div>
          <p className="break-all text-[12px] text-[var(--text-secondary)]">{__('Example:')} <code className="text-[var(--link)]">{permalinkExample(siteURL, draft.structure)}</code></p>
        </div>
        <AdminFormControl
          field={localizeAdminField(permalinkSettingsFields.category_base, __)}
          value={draft.category_base}
          onChange={(categoryBase) => change({ category_base: slugBase(text(categoryBase)) })}
        />
        <AdminFormControl
          field={localizeAdminField(permalinkSettingsFields.tag_base, __)}
          value={draft.tag_base}
          onChange={(tagBase) => change({ tag_base: slugBase(text(tagBase)) })}
        />
        <p className="col-span-12 break-all text-[12px] text-[var(--text-secondary)] sm:col-span-6">{__('Category example:')} <code className="text-[var(--link)]">{`${siteURL}/${draft.category_base || 'category'}/news/`}</code></p>
        <p className="col-span-12 break-all text-[12px] text-[var(--text-secondary)] sm:col-span-6">{__('Tag example:')} <code className="text-[var(--link)]">{`${siteURL}/${draft.tag_base || 'tag'}/featured/`}</code></p>

        <div className="col-span-12 mt-2 flex items-center gap-3 border-t border-[var(--border)] pt-4">
          <Button type="submit" size="sm" className="h-11 rounded-[2px] sm:h-10" disabled={!dirty || update.isPending}>{__(update.isPending ? 'Saving…' : 'Save Changes')}</Button>
          {dirty && !update.isPending && (
            <button type="button" className="min-h-9 px-2 text-[var(--link)] hover:underline" onClick={() => { setDraft(settings.data); update.reset(); }}>{__('Discard changes')}</button>
          )}
        </div>
      </form>
    </PermalinkMain>
  );
}

function PermalinkMain({ children }: { children: React.ReactNode }) {
  const __ = useAdminTranslations();
  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help={__('Permalink Settings control how public Post, Page, Category, and Tag addresses are formed for the current Site.')} />
      <AdminPageHeader title={__('Settings')} />
      <SiteSettingsTabs value="permalinks" />
      {children}
    </main>
  );
}

function comparable(settings: SitePermalinkSettings) {
  return JSON.stringify({ structure: settings.structure, category_base: settings.category_base, tag_base: settings.tag_base });
}

function normalizeStructure(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return `/${trimmed.replace(/^\/+|\/+$/g, '')}/`;
}

function normalizeBase(value: string) {
  return value.trim().replace(/^\/+|\/+$/g, '');
}

function slugBase(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-{2,}/g, '-').replace(/^-+/, '');
}

function permalinkExample(siteURL: string, structure: string) {
  if (!structure) return `${siteURL}/?p=123`;
  const example = normalizeStructure(structure)
    .replaceAll('%year%', '2026')
    .replaceAll('%monthnum%', '08')
    .replaceAll('%day%', '14')
    .replaceAll('%hour%', '10')
    .replaceAll('%minute%', '30')
    .replaceAll('%second%', '00')
    .replaceAll('%post_id%', '123')
    .replaceAll('%postname%', 'sample-post')
    .replaceAll('%category%', 'news')
    .replaceAll('%author%', 'site-editor');
  return `${siteURL}${example}`;
}

function permalinkSettingsError(error: unknown) {
  if (error instanceof ApiError && error.status === 409) return 'These settings changed after you opened them. Reload the page before saving again.';
  if (error instanceof ApiError && error.status === 400) return 'Choose a valid permalink structure and archive bases.';
  if (error instanceof ApiError && error.status === 403) return 'Your access changed before these settings could be saved.';
  return 'Permalink settings could not be saved. Try again.';
}
