'use client';

import {
  ApiError,
  type ActiveLanguage,
  type AdminLanguage,
  type SiteSettings,
  useActiveLanguages,
  useSiteSettings,
  useUpdateSiteSettings,
} from '@platform/api-client';
import { AdminFormControl, Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, ErrorState, Input, Tabs, TabsContent, TabsList, TabsTrigger } from '@platform/ui';
import { type RefObject, useEffect, useState } from 'react';
import { createFieldDefinition } from '@platform/field';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { localizeAdminField, useAdminTranslations } from './adminLocalization';
import { usePrimaryLanguageOptions } from './SiteRegionalSelects';
import { siteSettingsFields } from './settingsFieldDefinitions';
import { useUnsavedChanges } from './useUnsavedChanges';
import { SiteSettingsTabs } from './SiteSettingsTabs';
import { ADMIN_LANGUAGE_CHANGED_EVENT, rememberAdminLanguage } from './adminLanguageContext';

type DraftSettings = Omit<SiteSettings, 'icon_url'> & { icon_url: string | null };

export function LanguageGeneralDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const __ = useAdminTranslations();
  const settings = useSiteSettings({ retry: false });
  const activeLanguages = useActiveLanguages({ retry: false });
  const update = useUpdateSiteSettings();
  const [draft, setDraft] = useState<DraftSettings>();
  const languages = usePrimaryLanguageOptions(draft?.primary_locale ?? 'en');

  useEffect(() => {
    if (settings.data) setDraft(settings.data);
  }, [settings.data]);

  const save = (next: DraftSettings) => {
    update.mutate(toUpdateInput(next), { onSuccess: onClose });
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && !update.isPending && onClose()}>
      <DialogContent className="sm:max-w-2xl" closeDisabled={update.isPending}>
        <DialogHeader>
          <DialogTitle>{__('General language settings')}</DialogTitle>
          <DialogDescription>{__('Choose the primary language and public address directories for active languages.')}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {settings.isLoading || activeLanguages.isLoading || !draft ? (
            settings.error || activeLanguages.error
              ? <ErrorState title={__('Language Settings unavailable')} onRetry={() => { settings.refetch(); activeLanguages.refetch(); }} />
              : <p className="py-6 text-sm text-[var(--text-secondary)]">{__('Loading Language Settings…')}</p>
          ) : (
            <GeneralLanguageSettings
              draft={draft}
              languages={languages}
              activeLanguages={activeLanguages.data ?? []}
              pending={update.isPending}
              dirty={Boolean(settings.data && languageComparable(draft) !== languageComparable(settings.data))}
              onChange={setDraft}
              onDiscard={() => { if (settings.data) setDraft(settings.data); update.reset(); }}
              onSave={() => { if (draft) save(draft); }}
            />
          )}
        </DialogBody>
        {update.error && <p className="px-5 pb-2 text-sm text-[var(--danger)]" role="alert">{__(languageSettingsError(update.error))}</p>}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The per-language entry point used by every Language registry scope. Keeping
 * Settings and translation entry points make the selected locale explicit
 * before a user edits content. Only registered translation authorities are
 * shown, so an unavailable editor is never presented as a working control.
 */
export function LanguageManagementDialog({ language, scopeType, siteID, primaryLocale, returnFocusRef, onClose }: {
  language?: AdminLanguage;
  scopeType: 'site' | 'network' | 'platform';
  siteID?: string;
  primaryLocale?: string;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const __ = useAdminTranslations();
  const [tab, setTab] = useState<'settings' | 'editor'>('settings');
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [settingsPending, setSettingsPending] = useState(false);
  const canTranslate = scopeType === 'site' && language?.effective_state === 'enabled' && language.locale !== primaryLocale;
  const discardMessage = __('Discard your unsaved language settings?');
  useEffect(() => {
    setTab('settings');
    setSettingsDirty(false);
    setSettingsPending(false);
  }, [language?.language_key]);
  useUnsavedChanges(settingsDirty && !settingsPending, discardMessage);
  const requestClose = () => {
    if (settingsPending || (settingsDirty && !window.confirm(discardMessage))) return;
    onClose();
  };
  const selectTab = (next: string) => {
    if (next !== 'settings' && next !== 'editor') return;
    if (settingsDirty && !window.confirm(discardMessage)) return;
    setTab(next);
  };
  return (
    <Dialog open={Boolean(language)} onOpenChange={(open) => !open && requestClose()}>
      <DialogContent className="h-[min(760px,calc(100dvh-2rem))] max-w-[min(1180px,calc(100%-2rem))]" closeDisabled={settingsPending} onCloseAutoFocus={(event) => {
        const target = returnFocusRef.current;
        if (!target?.isConnected) return;
        event.preventDefault();
        target.focus();
      }}>
        {language && <Tabs value={tab} onValueChange={selectTab} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle><span className="mr-2" aria-hidden="true">{language.flag_emoji}</span>{language.name} <span className="text-sm font-normal text-[var(--text-secondary)]">({language.locale})</span></DialogTitle>
            <DialogDescription>{scopeType === 'site' && language.effective_state === 'enabled' ? __('Configure this language’s public address and primary status.') : __('Language Settings')}</DialogDescription>
            <TabsList className="mt-3" aria-label={__('Language settings sections')}>
              <TabsTrigger value="settings">{__('Settings')}</TabsTrigger>
              {canTranslate && <TabsTrigger value="editor">{__('Translate')}</TabsTrigger>}
            </TabsList>
          </DialogHeader>
          <DialogBody className="bg-[var(--surface-2)]">
            <TabsContent value="settings"><LanguageManagementSettings language={language} scopeType={scopeType} onDirtyChange={setSettingsDirty} onPendingChange={setSettingsPending} /></TabsContent>
            {canTranslate && <TabsContent value="editor"><LanguageEditorPanel language={language} siteID={siteID} /></TabsContent>}
          </DialogBody>
          <DialogFooter><Button variant="outline" disabled={settingsPending} onClick={requestClose}>{__('Close')}</Button></DialogFooter>
        </Tabs>}
      </DialogContent>
    </Dialog>
  );
}

function LanguageManagementSettings({ language, scopeType, onDirtyChange, onPendingChange }: { language: AdminLanguage; scopeType: 'site' | 'network' | 'platform'; onDirtyChange: (dirty: boolean) => void; onPendingChange: (pending: boolean) => void }) {
  const __ = useAdminTranslations();
  const state = language.effective_state === 'enabled' ? __('Active') : __('Inactive');
  const source = language.effective_source_scope?.scope_type ? scopeLabel(language.effective_source_scope.scope_type, __) : scopeLabel(scopeType, __);
  return <div className="grid gap-4 lg:grid-cols-2">
    <section className="border border-[var(--border)] bg-[var(--surface)] p-4">
      <h2 className="text-sm font-semibold">{__('Language level')}</h2>
      <p className="mt-1 text-sm leading-5 text-[var(--text-secondary)]">{scopeType === 'site' && language.effective_state === 'enabled' ? __('Choose the primary language and public address directories for active languages.') : __('Language Settings')}</p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        <Info label={__('Status')} value={state} />
        <Info label={__('Language level')} value={scopeLabel(scopeType, __)} />
        <Info label={__('Locale')} value={language.locale} mono />
        <Info label={__('Source')} value={source} />
        <Info label={__('Version')} value={language.version} mono />
      </dl>
      {language.blockers.length > 0 && <div className="mt-4 border-l-4 border-[var(--border-strong)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text-primary)]"><strong>{__('Unavailable')}</strong><ul className="mt-1 list-disc pl-5">{language.blockers.map((blocker) => <li key={`${blocker.code}-${blocker.language_key ?? ''}`}>{blocker.message}</li>)}</ul></div>}
    </section>
    {scopeType === 'site' && language.effective_state === 'enabled' && <SiteLanguageSettings language={language} onDirtyChange={onDirtyChange} onPendingChange={onPendingChange} />}
  </div>;
}

function SiteLanguageSettings({ language, onDirtyChange, onPendingChange }: { language: AdminLanguage; onDirtyChange: (dirty: boolean) => void; onPendingChange: (pending: boolean) => void }) {
  const __ = useAdminTranslations();
  const settings = useSiteSettings({ retry: false });
  const activeLanguages = useActiveLanguages({ retry: false });
  const update = useUpdateSiteSettings();
  useEffect(() => { onPendingChange(update.isPending); }, [onPendingChange, update.isPending]);
  if (settings.isLoading || activeLanguages.isLoading) return <section className="border border-[var(--border)] bg-[var(--surface)] p-4"><p className="text-sm text-[var(--text-secondary)]">{__('Loading Language Settings…')}</p></section>;
  const activeLanguage = activeLanguages.data?.find((candidate) => candidate.language_key === language.language_key);
  if (settings.error || activeLanguages.error || !settings.data || !activeLanguage) return <section className="border border-[var(--border)] bg-[var(--surface)] p-4"><ErrorState title={__('Language Settings unavailable')} onRetry={() => { settings.refetch(); activeLanguages.refetch(); }} /></section>;
  return <SiteLanguageSettingsForm key={`${language.language_key}-${settings.data.primary_locale}-${settings.data.language_paths.map((item) => `${item.locale}:${item.path_segment}`).join('|')}`} language={activeLanguage} languages={activeLanguages.data ?? []} draft={settings.data} pending={update.isPending} error={update.error} onDirtyChange={onDirtyChange} onSave={(next) => update.mutate(toUpdateInput(next), { onSuccess: () => onDirtyChange(false) })} />;
}

function SiteLanguageSettingsForm({ language, languages, draft, pending, error, onDirtyChange, onSave }: { language: ActiveLanguage; languages: readonly ActiveLanguage[]; draft: DraftSettings; pending: boolean; error: unknown; onDirtyChange: (dirty: boolean) => void; onSave: (next: DraftSettings) => void }) {
  const __ = useAdminTranslations();
  const configuration = useLanguageConfiguration(language, draft, draft.primary_locale);
  useEffect(() => {
    onDirtyChange(configuration.dirty);
    return () => onDirtyChange(false);
  }, [configuration.dirty, onDirtyChange]);
  return <section className="border border-[var(--border)] bg-[var(--surface)] p-4">
    <h2 className="text-sm font-semibold">{__('Settings')}</h2>
    <form className="mt-3 grid gap-4" onSubmit={(event) => { event.preventDefault(); onSave(configuration.next(languages)); }}>
      <LanguageConfigurationFields {...configuration} pending={pending} />
      {error ? <p className="text-sm text-[var(--destructive)]" role="alert">{__(languageSettingsError(error))}</p> : null}
      <div className="border-t border-[var(--border)] pt-3"><Button type="submit" size="sm" disabled={pending}>{__(pending ? 'Saving…' : 'Save Changes')}</Button></div>
    </form>
  </section>;
}

function LanguageEditorPanel({ language, siteID }: { language: AdminLanguage; siteID?: string }) {
  const __ = useAdminTranslations();
  const coverage = [
    { key: 'posts', label: __('Posts'), href: '/admin/posts' },
    { key: 'pages', label: __('Pages'), href: '/admin/pages' },
    { key: 'categories', label: __('Categories'), href: '/admin/posts/categories' },
    { key: 'tags', label: __('Tags'), href: '/admin/posts/tags' },
  ];
  return <div className="grid gap-4">
    <div className="border border-[var(--border)] bg-[var(--surface)] p-4">
      <h2 className="text-sm font-semibold">{__('Translate')}</h2>
      <p className="mt-1 text-sm text-[var(--text-secondary)]">{__('Primary-language content is shown as a starting point. Saving creates the linked {locale} translation; leaving without saving creates nothing.', { locale: language.locale })}</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{coverage.map((item) => <article key={item.key} className="border border-[var(--border)] bg-[var(--surface)] p-4">
      <h3 className="text-sm font-semibold">{item.label}</h3>
      <a className="mt-3 inline-flex min-h-9 items-center text-sm font-semibold text-[var(--link)] hover:underline" href={item.href} onClick={() => selectEditorLanguage(siteID, language.locale)}>{__('Open')}</a>
    </article>)}</div>
    <p className="border-l-4 border-[var(--teal-600)] bg-[var(--accent-subtle)] px-3 py-2 text-sm leading-5 text-[var(--text-primary)]">{__('Primary-language fallback; save to create this translation')}</p>
  </div>;
}

function selectEditorLanguage(siteID: string | undefined, locale: string) {
  if (!siteID) return;
  rememberAdminLanguage(window.localStorage, siteID, locale);
  window.dispatchEvent(new CustomEvent(ADMIN_LANGUAGE_CHANGED_EVENT, { detail: { siteID, locale } }));
}
function Info({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) { return <div><dt className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">{label}</dt><dd className={`mt-1 text-sm ${mono ? 'font-mono' : ''}`}>{value}</dd></div>; }
function scopeLabel(scope: 'site' | 'network' | 'platform', translate: (message: string) => string) { return translate(scope === 'site' ? 'Site' : scope === 'network' ? 'Network' : 'Platform'); }

export function LanguageSettingsWorkspace() {
  const __ = useAdminTranslations();
  const settings = useSiteSettings({ retry: false });
  const activeLanguages = useActiveLanguages({ retry: false });
  const update = useUpdateSiteSettings();
  const [draft, setDraft] = useState<DraftSettings>();
  const [tab, setTab] = useState<'general' | 'languages'>('general');
  const [selected, setSelected] = useState<ActiveLanguage>();
  const languages = usePrimaryLanguageOptions(draft?.primary_locale ?? 'en');

  useEffect(() => {
    if (settings.data && !draft) setDraft(settings.data);
  }, [draft, settings.data]);

  const dirty = Boolean(draft && settings.data && languageComparable(draft) !== languageComparable(settings.data));
  useUnsavedChanges(dirty && !update.isPending, __('Discard your unsaved language settings?'));

  if (settings.isLoading || activeLanguages.isLoading || !draft) {
    return <LanguageShell><ErrorOrLoading error={settings.error ?? activeLanguages.error} onRetry={() => { settings.refetch(); activeLanguages.refetch(); }} /></LanguageShell>;
  }

  if (activeLanguages.error) {
    return <LanguageShell><ErrorOrLoading error={activeLanguages.error} onRetry={() => activeLanguages.refetch()} /></LanguageShell>;
  }

  const save = (next: DraftSettings = draft) => {
    update.mutate(toUpdateInput(next), { onSuccess: (saved) => setDraft(saved) });
  };

  return (
    <LanguageShell>
      {update.isSuccess && !dirty && <Notice tone="success">{__('Settings saved.')}</Notice>}
      {update.error && <Notice tone="error">{__(languageSettingsError(update.error))}</Notice>}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-strong)]">
        <div role="tablist" aria-label={__('Language settings sections')} className="flex gap-1">
          <Tab active={tab === 'general'} onClick={() => setTab('general')}>{__('General')}</Tab>
          <Tab active={tab === 'languages'} onClick={() => setTab('languages')}>{__('Languages')}</Tab>
        </div>
      </div>

      {tab === 'general' ? (
        <GeneralLanguageSettings
          draft={draft}
          languages={languages}
          activeLanguages={activeLanguages.data ?? []}
          pending={update.isPending}
          dirty={dirty}
          onChange={setDraft}
          onDiscard={() => {
            setDraft(settings.data);
            update.reset();
          }}
          onSave={() => save()}
        />
      ) : (
        <LanguageList languages={activeLanguages.data ?? []} primaryLocale={draft.primary_locale} onSelect={setSelected} />
      )}

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(undefined)}>
        {selected && <LanguageConfigDialog language={selected} languages={activeLanguages.data ?? []} draft={draft} primaryLocale={draft.primary_locale} pending={update.isPending} onClose={() => setSelected(undefined)} onSave={(next) => { save(next); setSelected(undefined); }} />}
      </Dialog>
    </LanguageShell>
  );
}

function GeneralLanguageSettings({ draft, languages, activeLanguages, pending, dirty, onChange, onDiscard, onSave }: {
  draft: DraftSettings;
  languages: ReturnType<typeof usePrimaryLanguageOptions>;
  activeLanguages: readonly ActiveLanguage[];
  pending: boolean;
  dirty: boolean;
  onChange: (next: DraftSettings) => void;
  onDiscard: () => void;
  onSave: () => void;
}) {
  const __ = useAdminTranslations();
  return (
    <form className="grid min-w-0 grid-cols-12 gap-3 text-[13px]" onSubmit={(event) => { event.preventDefault(); if (dirty) onSave(); }}>
      <div className="col-span-12 border border-[var(--border)] bg-[var(--surface)] p-4">
        <h2 className="text-sm font-semibold">{__('Language level')}</h2>
        <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{__('Choose the primary language and the public address directory for each additional language.')}</p>
        <AdminFormControl
          disabled={languages.loading}
          field={localizeAdminField(siteSettingsFields.primary_locale, __)}
          options={languages.options.map((option) => ({ ...option, label: __(option.label) }))}
          value={draft.primary_locale}
          onChange={(value) => {
            const primaryLocale = String(value);
            onChange({
              ...draft,
              primary_locale: primaryLocale,
              language_paths: normalizeLanguagePaths(
                draft.language_paths,
                activeLanguages,
                primaryLocale,
              ),
            });
          }}
        />
        <label className="mt-4 flex min-h-11 items-center gap-3 border-t border-[var(--border)] pt-4 text-sm">
          <input
            type="checkbox"
            checked={draft.browser_locale_fallback === true}
            onChange={(event) => onChange({ ...draft, browser_locale_fallback: event.target.checked })}
          />
          <span>
            <span className="block font-semibold">{__('Prefer browser language')}</span>
            <span className="block text-xs font-normal text-[var(--text-secondary)]">{__('Use an active browser language for public content and UI when available; otherwise use the Site default.')}</span>
          </span>
        </label>
        <fieldset className="mt-4 border-t border-[var(--border)] pt-4">
          <legend className="text-sm font-semibold">{__('Language addresses')}</legend>
          <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{__('The primary language uses the Site address without a language directory. Choose one unique directory for every other active language.')}</p>
          <div className="mt-3 grid min-w-0 grid-cols-12 gap-3">
            {activeLanguages.map((language) => {
              const primary = language.locale === draft.primary_locale;
              const path = draft.language_paths.find((item) => item.locale === language.locale)?.path_segment ?? language.path_segment;
              return <AdminFormControl key={language.language_key} disabled={primary} field={languagePathField(language, primary, __)} value={primary ? __('Site root') : path} onChange={(value) => onChange({ ...draft, language_paths: replaceLanguagePath(draft.language_paths, language.locale, String(value)) })} />;
            })}
          </div>
        </fieldset>
      </div>
      <div className="col-span-12 flex items-center gap-3 border-t border-[var(--border)] pt-3">
        <Button type="submit" size="sm" className="h-10 rounded-[2px]" disabled={!dirty || pending}>{__(pending ? 'Saving…' : 'Save Changes')}</Button>
        {dirty && !pending && <button type="button" className="min-h-9 px-2 text-[var(--link)] hover:underline" onClick={onDiscard}>{__('Discard changes')}</button>}
      </div>
    </form>
  );
}

function LanguageList({ languages, primaryLocale, onSelect }: { languages: readonly ActiveLanguage[]; primaryLocale: string; onSelect: (language: ActiveLanguage) => void }) {
  const __ = useAdminTranslations();
  if (languages.length === 0) return <p className="border border-dashed border-[var(--border-strong)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--text-secondary)]">{__('No active languages. Add a Language to get started.')}</p>;
  return <div className="grid min-w-0 gap-2">{languages.map((language) => (
    <button key={language.language_key} type="button" className="flex items-center justify-between gap-4 border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-3 text-left hover:border-[var(--teal-600)]" onClick={() => onSelect(language)}>
      <span className="flex min-w-0 items-center gap-3"><span className="text-xl" aria-hidden="true">{language.flag_emoji}</span><span className="min-w-0"><strong className="block truncate text-sm">{__(language.name)}</strong><span className="block text-xs text-[var(--text-secondary)]">{language.locale}</span></span></span>
      <span className="shrink-0 text-xs text-[var(--text-secondary)]">{language.locale === primaryLocale ? __('Primary language') : __('Configure')}</span>
    </button>
  ))}</div>;
}

function LanguageConfigDialog({ language, languages, draft, primaryLocale, pending, onClose, onSave }: { language: ActiveLanguage; languages: readonly ActiveLanguage[]; draft: DraftSettings; primaryLocale: string; pending: boolean; onClose: () => void; onSave: (next: DraftSettings) => void }) {
  const __ = useAdminTranslations();
  const configuration = useLanguageConfiguration(language, draft, primaryLocale);
  return <DialogContent className="sm:max-w-lg" closeDisabled={pending}>
    <DialogHeader><DialogTitle><span className="mr-2" aria-hidden="true">{language.flag_emoji}</span>{__(language.name)} <span className="text-sm font-normal text-[var(--text-secondary)]">({language.locale})</span></DialogTitle><DialogDescription>{__('Configure this language’s public address and primary status.')}</DialogDescription></DialogHeader>
    <DialogBody className="space-y-4">
      <LanguageConfigurationFields {...configuration} pending={pending} />
    </DialogBody>
    <DialogFooter><Button type="button" variant="outline" disabled={pending} onClick={onClose}>{__('Cancel')}</Button><Button type="button" disabled={pending} onClick={() => onSave(configuration.next(languages))}>{__(pending ? 'Saving…' : 'Save Changes')}</Button></DialogFooter>
  </DialogContent>;
}

function useLanguageConfiguration(language: ActiveLanguage, draft: DraftSettings, primaryLocale: string) {
  const primary = language.locale === primaryLocale;
  const existing = draft.language_paths.find((item) => item.locale === language.locale)?.path_segment ?? language.path_segment;
  const [path, setPath] = useState(existing);
  const [makePrimary, setMakePrimary] = useState(primary);
  const dirty = makePrimary !== primary || (!makePrimary && path !== existing);
  return {
    primary,
    dirty,
    path,
    makePrimary,
    setPath,
    setMakePrimary,
    next(languages: readonly ActiveLanguage[]): DraftSettings {
      const nextPrimaryLocale = makePrimary ? language.locale : draft.primary_locale;
      const languagePaths = makePrimary
        ? normalizeLanguagePaths(draft.language_paths, languages, nextPrimaryLocale, draft.primary_locale)
        : replaceLanguagePath(draft.language_paths, language.locale, path);
      return { ...draft, primary_locale: nextPrimaryLocale, language_paths: languagePaths };
    },
  };
}

function LanguageConfigurationFields({ primary, path, makePrimary, setPath, setMakePrimary, pending }: ReturnType<typeof useLanguageConfiguration> & { pending: boolean }) {
  const __ = useAdminTranslations();
  return <>
    <label className="flex min-h-10 items-center gap-2 text-[13px] font-medium">
      <input type="checkbox" checked={makePrimary} disabled={primary || pending} onChange={(event) => setMakePrimary(event.target.checked)} />
      {__('Use as primary language')}
    </label>
    <label className="grid gap-1 text-[13px] font-semibold">
      {__('Language directory')}
      <Input disabled={makePrimary || pending} value={makePrimary ? '' : path} placeholder={makePrimary ? __('Site root') : __('Enter the directory without slashes.')} onChange={(event) => setPath(event.target.value)} />
    </label>
    {makePrimary && <p className="text-xs text-[var(--text-secondary)]">{__('Primary language uses the Site root address.')}</p>}
  </>;
}

function LanguageShell({ children }: { children: React.ReactNode }) {
  return <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5"><AdminScreenMeta help="Choose the primary language and the public address directory for each additional language." /><AdminPageHeader title="Settings" /><SiteSettingsTabs value="language" />{children}</main>;
}

function Tab({ active, children, onClick }: { active: boolean; children: React.ReactNode; onClick: () => void }) { return <button type="button" role="tab" aria-selected={active} className={`border-b-2 px-3 py-2 text-[13px] ${active ? 'border-[var(--teal-600)] font-semibold text-[var(--link)]' : 'border-transparent text-[var(--text-secondary)]'}`} onClick={onClick}>{children}</button>; }
function Notice({ children, tone }: { children: React.ReactNode; tone: 'success' | 'error' }) { return <p className={`mb-3 border-l-4 px-3 py-2 text-[13px] ${tone === 'success' ? 'border-[var(--success-border)] bg-[var(--success-surface)] text-[var(--success)]' : 'border-[var(--danger-border)] bg-[var(--danger-surface)] text-[var(--danger)]'}`} role={tone === 'error' ? 'alert' : 'status'}>{children}</p>; }
function ErrorOrLoading({ error, onRetry }: { error: Error | null; onRetry: () => void }) { const __ = useAdminTranslations(); return error ? <ErrorState title={__('Language Settings unavailable')} onRetry={onRetry} /> : <p className="py-6 text-sm text-[var(--text-secondary)]">{__('Loading Language Settings…')}</p>; }

function languagePathField(language: ActiveLanguage, primary: boolean, translate: (message: string) => string) { return createFieldDefinition({ key: `language_path_${language.locale}`, label: translate(language.name), field_type: 'text', general: { width: 6, description: primary ? translate('The primary language uses the Site root.') : translate('Enter the directory without slashes.'), placeholder: '' }, input: { required: !primary } }); }
function replaceLanguagePath(paths: SiteSettings['language_paths'], locale: string, pathSegment: string): SiteSettings['language_paths'] { return [...paths.filter((path) => path.locale !== locale), { locale, path_segment: pathSegment.replace(/^\/+|\/+$/gu, '').toLowerCase() }].sort((left, right) => left.locale.localeCompare(right.locale)); }
function normalizeLanguagePaths(paths: SiteSettings['language_paths'], languages: readonly ActiveLanguage[], primaryLocale: string, formerPrimaryLocale?: string): SiteSettings['language_paths'] {
  const languageByLocale = new Map(languages.map((language) => [language.locale, language]));
  const locales = new Set(paths.map((path) => path.locale));
  languages.forEach((language) => locales.add(language.locale));
  if (formerPrimaryLocale) locales.add(formerPrimaryLocale);
  return [...locales]
    .filter((locale) => locale !== primaryLocale)
    .map((locale) => ({
      locale,
      path_segment: paths.find((path) => path.locale === locale)?.path_segment
        ?? languageByLocale.get(locale)?.path_segment
        ?? locale.split(/[-_]/u)[0]?.toLowerCase()
        ?? locale.toLowerCase(),
    }))
    .sort((left, right) => left.locale.localeCompare(right.locale));
}
function languageComparable(settings: DraftSettings | SiteSettings): string { return JSON.stringify({ primary_locale: settings.primary_locale, language_paths: settings.language_paths, browser_locale_fallback: settings.browser_locale_fallback === true }); }
function toUpdateInput(settings: DraftSettings) { return { site_title: settings.site_title.trim(), tagline: settings.tagline.trim(), administration_email: settings.administration_email.trim(), phone: settings.phone.trim(), status: settings.status, primary_locale: settings.primary_locale, language_paths: settings.language_paths.filter((path) => path.locale !== settings.primary_locale), timezone: settings.timezone, date_format: settings.date_format.trim(), icon_asset_id: settings.icon_asset_id, browser_locale_fallback: settings.browser_locale_fallback === true, design_system: settings.design_system_overrides }; }
function languageSettingsError(error: unknown): string { return error instanceof ApiError && error.status === 403 ? 'Your access changed before these settings could be saved.' : error instanceof ApiError && error.status === 400 ? 'Check the highlighted values and choose an active language.' : 'Settings could not be saved. Try again.'; }
