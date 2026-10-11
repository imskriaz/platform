'use client';

import {
  ApiError,
  type SiteBehaviorSettings,
  type SiteSettings,
  useSiteSettings,
  useUpdateSiteSettings,
} from '@platform/api-client';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, ErrorState, NativeSelect } from '@platform/ui';
import { useEffect, useState } from 'react';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { useAdminTranslations } from './adminLocalization';
import { SiteSettingsTabs, type SiteSettingsSection } from './SiteSettingsTabs';
import { useUnsavedChanges } from './useUnsavedChanges';
import { useAdminTermChoices } from './adminTermChoices';
import { AdminTermChoiceControls } from './AdminTermChoiceControls';

type BehaviorSection = Extract<SiteSettingsSection, 'writing' | 'reading' | 'discussion'>;

export function SiteBehaviorSettingsWorkspace({ section }: { section: BehaviorSection }) {
  const __ = useAdminTranslations();
  const settings = useSiteSettings({ retry: false });
  const update = useUpdateSiteSettings();
  const [draft, setDraft] = useState<SiteBehaviorSettings>();
  const categories = useAdminTermChoices('category', settings.data?.primary_locale ?? '',
    section === 'writing' && Boolean(settings.data), draft?.default_post_category_term_id ?? '', true);

  useEffect(() => {
    if (settings.data && !draft) setDraft(settings.data.behavior);
  }, [draft, settings.data]);

  const dirty = Boolean(draft && settings.data && JSON.stringify(draft) !== JSON.stringify(settings.data.behavior));
  useUnsavedChanges(dirty && !update.isPending, __('Discard your unsaved Site settings?'));

  if (settings.isLoading || !settings.data || !draft) {
    return <SettingsShell section={section}>{settings.error ? <ErrorState title={__('Settings unavailable')} onRetry={() => settings.refetch()} /> : <p className="py-6 text-sm text-[var(--text-secondary)]" aria-live="polite">{__('Loading Settings…')}</p>}</SettingsShell>;
  }

  return (
    <SettingsShell section={section}>
      {update.isSuccess && !dirty && <Notice kind="success">{__('Settings saved.')}</Notice>}
      {update.error && <Notice kind="error">{__(settingsError(update.error))}</Notice>}
      <form
        className="grid max-w-3xl gap-4 text-[13px]"
        aria-busy={update.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (!dirty || update.isPending || section === 'writing' && draft.default_post_category_term_id
            && !categories.items.some(term => term.id === draft.default_post_category_term_id)) return;
          update.mutate(toUpdateInput(settings.data, draft), { onSuccess: (saved) => setDraft(saved.behavior) });
        }}
      >
        {section === 'writing' && (
          <Card>
            <CardHeader><CardTitle>{__('Writing defaults')}</CardTitle><CardDescription>{__('Choose the starting Category and format for new Posts.')}</CardDescription></CardHeader>
            <CardContent className="grid gap-4">
              <SettingSelect label={__('Default Post Category')} value={draft.default_post_category_term_id ?? ''} onChange={(value) => {
                const selected = categories.items.find(term => term.id === value); if (selected) categories.remember(selected);
                setDraft({ ...draft, default_post_category_term_id: value || null });
              }} disabled={categories.loading || update.isPending}>
                <option value="">{__('None')}</option>
                {draft.default_post_category_term_id && !categories.items.some(term => term.id === draft.default_post_category_term_id) && <option value={draft.default_post_category_term_id} disabled>{__('Categories could not be loaded.')}</option>}
                {categories.items.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </SettingSelect>
              <AdminTermChoiceControls choices={categories} taxonomy="category" disabled={update.isPending} />
              <SettingSelect label={__('Default Post Format')} value={draft.default_post_format} disabled={update.isPending} onChange={(value) => setDraft({ ...draft, default_post_format: value as SiteBehaviorSettings['default_post_format'] })}>
                {POST_FORMATS.map((format) => <option key={format} value={format}>{__(titleCase(format))}</option>)}
              </SettingSelect>
            </CardContent>
          </Card>
        )}
        {section === 'reading' && (
          <Card>
            <CardHeader><CardTitle>{__('Reading')}</CardTitle><CardDescription>{__('Control the public Posts list and search-engine indexing.')}</CardDescription></CardHeader>
            <CardContent className="grid gap-4">
              <SettingNumber label={__('Posts per page')} disabled={update.isPending} value={draft.posts_per_page} minimum={1} maximum={100} onChange={(value) => setDraft({ ...draft, posts_per_page: value })} />
              <SettingCheckbox label={__('Allow search engines to index this Site')} disabled={update.isPending} checked={draft.search_engine_visibility} onChange={(checked) => setDraft({ ...draft, search_engine_visibility: checked })} />
              <p className="text-xs leading-5 text-[var(--text-secondary)]">{__('Home Page and Posts Page are presentation choices managed in the Customiser.')}</p>
              <Button asChild size="sm" variant="outline"><Link href="/admin/customiser">{__('Open Customiser')}</Link></Button>
            </CardContent>
          </Card>
        )}
        {section === 'discussion' && (
          <Card>
            <CardHeader><CardTitle>{__('Discussion')}</CardTitle><CardDescription>{__('Set the default comment behavior for new Posts.')}</CardDescription></CardHeader>
            <CardContent className="grid gap-4">
              <SettingCheckbox label={__('Allow comments on new Posts')} disabled={update.isPending} checked={draft.comments_enabled} onChange={(checked) => setDraft({ ...draft, comments_enabled: checked })} />
              <SettingNumber label={__('Maximum reply depth')} disabled={update.isPending} value={draft.comment_thread_depth} minimum={1} maximum={8} onChange={(value) => setDraft({ ...draft, comment_thread_depth: value })} />
              <p className="text-xs leading-5 text-[var(--text-secondary)]">{__('New comments continue to enter moderation before they appear publicly.')}</p>
            </CardContent>
          </Card>
        )}
        <div className="flex items-center gap-3 border-t border-[var(--border)] pt-4">
          <Button type="submit" size="sm" disabled={!dirty || update.isPending || Boolean(section === 'writing' && draft.default_post_category_term_id
            && !categories.items.some(term => term.id === draft.default_post_category_term_id))}>{__(update.isPending ? 'Saving…' : 'Save Changes')}</Button>
          {dirty && !update.isPending && <button type="button" className="min-h-9 px-2 text-[var(--link)] hover:underline" onClick={() => { setDraft(settings.data?.behavior); update.reset(); }}>{__('Discard changes')}</button>}
        </div>
      </form>
    </SettingsShell>
  );
}

export function SiteInformationalSettingsWorkspace({ section }: { section: 'media' | 'privacy' }) {
  const __ = useAdminTranslations();
  return (
    <SettingsShell section={section}>
      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>{__(section === 'media' ? 'Media' : 'Privacy')}</CardTitle>
          <CardDescription>{__(section === 'media' ? 'Media uses the Site Media Library’s safe upload rules.' : 'Choose the published Page that contains this Site’s privacy policy.')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm">
          {section === 'media' ? <><p>{__('Images and files may be up to 10 MB. MP4 and WebM video may be up to 32 MB.')}</p><p className="text-[var(--text-secondary)]">{__('Original assets are stored once. Fixed thumbnail sizes are unavailable until an image-derivative provider is active.')}</p><Button asChild size="sm" variant="outline"><Link href="/admin/media">{__('Open Media Library')}</Link></Button></> : <><p className="text-[var(--text-secondary)]">{__('Create or update the policy in Pages, then select it under Site pages in the Customiser.')}</p><div className="flex flex-wrap gap-2"><Button asChild size="sm" variant="outline"><Link href="/admin/customiser">{__('Open Customiser')}</Link></Button><Button asChild size="sm" variant="outline"><Link href="/admin/pages">{__('Open Pages')}</Link></Button></div></>}
        </CardContent>
      </Card>
    </SettingsShell>
  );
}

function SettingsShell({ section, children }: { section: SiteSettingsSection; children: React.ReactNode }) {
  const __ = useAdminTranslations();
  return <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5"><AdminScreenMeta help={__('Manage the current Site’s common settings.')} /><AdminPageHeader title={__('Settings')} /><SiteSettingsTabs value={section} />{children}</main>;
}

function SettingSelect({ label, value, disabled, onChange, children }: { label: string; value: string; disabled?: boolean; onChange: (value: string) => void; children: React.ReactNode }) {
  return <label className="grid min-w-0 w-full max-w-md gap-1.5 font-medium">{label}<NativeSelect className="font-normal" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>{children}</NativeSelect></label>;
}

function SettingNumber({ label, value, minimum, maximum, onChange, disabled }: { label: string; value: number; minimum: number; maximum: number; onChange: (value: number) => void; disabled?: boolean }) {
  return <label className="grid max-w-xs gap-1.5 font-medium">{label}<input className="h-10 border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal" type="number" min={minimum} max={maximum} disabled={disabled} value={value} onChange={(event) => onChange(Math.min(maximum, Math.max(minimum, Number(event.target.value) || minimum)))} /></label>;
}

function SettingCheckbox({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return <label className="flex min-h-10 items-center gap-2 font-medium"><input type="checkbox" disabled={disabled} checked={checked} onChange={(event) => onChange(event.target.checked)} />{label}</label>;
}

function Notice({ kind, children }: { kind: 'success' | 'error'; children: React.ReactNode }) {
  return <p className={`mb-4 border-l-4 px-3 py-2 text-[13px] ${kind === 'success' ? 'border-[var(--success-border)] bg-[var(--success-surface)] text-[var(--success)]' : 'border-[var(--danger-border)] bg-[var(--danger-surface)] text-[var(--danger)]'}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</p>;
}

function toUpdateInput(settings: SiteSettings, behavior: SiteBehaviorSettings) {
  return { site_title: settings.site_title, tagline: settings.tagline, administration_email: settings.administration_email, phone: settings.phone, status: settings.status, primary_locale: settings.primary_locale, language_paths: settings.language_paths, timezone: settings.timezone, date_format: settings.date_format, icon_asset_id: settings.icon_asset_id, browser_locale_fallback: settings.browser_locale_fallback, behavior };
}

function settingsError(error: unknown) {
  if (error instanceof ApiError && error.status === 403) return 'Your access changed before these settings could be saved.';
  if (error instanceof ApiError && error.status === 409) return 'These settings changed elsewhere. Reload and try again.';
  return 'Settings could not be saved. Check the values and try again.';
}

function titleCase(value: string) { return value.charAt(0).toUpperCase() + value.slice(1); }
const POST_FORMATS = ['standard', 'aside', 'gallery', 'link', 'image', 'quote', 'status', 'video', 'audio', 'chat'] as const;
