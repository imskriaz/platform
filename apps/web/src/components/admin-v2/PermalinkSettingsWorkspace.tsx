'use client';

import {
  ApiError,
  type SitePermalinkSettings,
  useAdminEnvironment,
  useSitePermalinkSettings,
  useUpdateSitePermalinkSettings,
} from '@alumnicommons/api-client';
import { Button, ErrorState, Input } from '@alumnicommons/ui';
import { useEffect, useRef, useState } from 'react';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';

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
  const environment = useAdminEnvironment();
  const settings = useSitePermalinkSettings({ retry: false });
  const update = useUpdateSitePermalinkSettings();
  const [draft, setDraft] = useState<SitePermalinkSettings>();
  const customInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (settings.data && !draft) setDraft(settings.data);
  }, [draft, settings.data]);

  const dirty = Boolean(draft && settings.data && comparable(draft) !== comparable(settings.data));

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (settings.isLoading || !draft) {
    return (
      <PermalinkMain>
        {settings.error ? (
          <ErrorState title="Permalink Settings unavailable" onRetry={() => settings.refetch()} />
        ) : (
          <p className="py-6 text-sm text-[var(--text-secondary)]" aria-live="polite">Loading Permalink Settings…</p>
        )}
      </PermalinkMain>
    );
  }

  const custom = !presets.some((preset) => preset.structure === draft.structure);
  const siteURL = environment.data?.site_url?.replace(/\/$/, '') ?? 'https://example.com';

  function change(change: Partial<SitePermalinkSettings>) {
    setDraft((current) => current ? { ...current, ...change } : current);
    update.reset();
  }

  function insertToken(token: string) {
    const input = customInputRef.current;
    const start = input?.selectionStart ?? draft!.structure.length;
    const end = input?.selectionEnd ?? start;
    const structure = `${draft!.structure.slice(0, start)}${token}${draft!.structure.slice(end)}`;
    change({ structure });
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  return (
    <PermalinkMain>
      {update.isSuccess && !dirty && (
        <p className="mb-4 border-l-4 border-emerald-600 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-900" role="status">Permalink settings saved.</p>
      )}
      {update.error && (
        <p className="mb-4 border-l-4 border-red-600 bg-red-50 px-3 py-2 text-[13px] text-red-900" role="alert">{permalinkSettingsError(update.error)}</p>
      )}

      <form
        className="max-w-[960px] text-[13px] text-[var(--text-primary)]"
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
        <fieldset className="border-0 p-0">
          <legend className="mb-2 text-sm font-semibold">Common Settings</legend>
          <div className="border-y border-[var(--border)] bg-white">
            {presets.map((preset) => (
              <label key={preset.label} className="grid min-h-16 cursor-pointer gap-1 border-b border-[var(--border)] px-3 py-2.5 last:border-b-0 sm:grid-cols-[180px_minmax(0,1fr)] sm:items-center sm:gap-4">
                <span className="flex items-center gap-2 font-semibold">
                  <input type="radio" name="permalink-structure" value={preset.structure} checked={draft.structure === preset.structure} onChange={() => change({ structure: preset.structure })} />
                  {preset.label}
                </span>
                <span className="min-w-0">
                  <span className="block text-[var(--text-secondary)]">{preset.description}</span>
                  <code className="mt-0.5 block break-all text-[12px] text-[var(--teal-700)]">{`${siteURL}/${preset.example}`}</code>
                </span>
              </label>
            ))}
            <div className="grid gap-2 px-3 py-3 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4">
              <label className="flex min-h-9 items-center gap-2 font-semibold" htmlFor="custom-permalink-structure">
                <input type="radio" name="permalink-structure" checked={custom} onChange={() => change({ structure: draft.structure || '/%postname%/' })} />
                Custom Structure
              </label>
              <div className="min-w-0">
                <div className="grid min-w-0 grid-cols-1 sm:flex sm:items-center">
                  <span className="truncate border border-b-0 border-[var(--border-strong)] bg-slate-100 px-2 leading-[43px] text-[var(--text-secondary)] sm:max-w-[45%] sm:border-b sm:border-r-0 sm:leading-[38px]" title={siteURL}>{siteURL}</span>
                  <Input
                    ref={customInputRef}
                    id="custom-permalink-structure"
                    className="h-11 min-w-0 flex-1 rounded-none font-mono text-[13px] sm:h-10"
                    maxLength={240}
                    value={custom ? draft.structure : ''}
                    onFocus={() => {
                      if (!custom) change({ structure: '/%postname%/' });
                    }}
                    onChange={(event) => change({ structure: event.target.value })}
                  />
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Available permalink tokens">
                  {structureTokens.map((token) => (
                    <button key={token} type="button" className="min-h-11 border border-[var(--border-strong)] bg-white px-2 font-mono text-[12px] text-[var(--teal-700)] hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[var(--teal-600)] sm:min-h-8" onClick={() => insertToken(token)}>{token}</button>
                  ))}
                </div>
                <p className="mt-2 break-all text-[12px] text-[var(--text-secondary)]">Example: <code className="text-[var(--teal-700)]">{permalinkExample(siteURL, draft.structure)}</code></p>
              </div>
            </div>
          </div>
        </fieldset>

        <fieldset className="mt-6 border-0 p-0">
          <legend className="mb-1 text-sm font-semibold">Optional</legend>
          <p className="mb-2 text-[var(--text-secondary)]">Use custom words before category and tag archive addresses.</p>
          <div className="border-y border-[var(--border)] bg-white px-3">
            <SettingsRow label="Category base" htmlFor="category-base">
              <Input id="category-base" className="h-11 w-full max-w-[360px] rounded-[2px] font-mono text-[13px] sm:h-10" maxLength={80} placeholder="category" value={draft.category_base} onChange={(event) => change({ category_base: slugBase(event.target.value) })} />
              <ExampleText>{`${siteURL}/${draft.category_base || 'category'}/news/`}</ExampleText>
            </SettingsRow>
            <SettingsRow label="Tag base" htmlFor="tag-base">
              <Input id="tag-base" className="h-11 w-full max-w-[360px] rounded-[2px] font-mono text-[13px] sm:h-10" maxLength={80} placeholder="tag" value={draft.tag_base} onChange={(event) => change({ tag_base: slugBase(event.target.value) })} />
              <ExampleText>{`${siteURL}/${draft.tag_base || 'tag'}/featured/`}</ExampleText>
            </SettingsRow>
          </div>
        </fieldset>

        <div className="mt-5 flex items-center gap-3 sm:ml-[200px]">
          <Button type="submit" size="sm" className="h-11 rounded-[2px] sm:h-10" disabled={!dirty || update.isPending}>{update.isPending ? 'Saving…' : 'Save Changes'}</Button>
          {dirty && !update.isPending && (
            <button type="button" className="min-h-9 px-2 text-[var(--teal-700)] hover:underline" onClick={() => { setDraft(settings.data); update.reset(); }}>Discard changes</button>
          )}
        </div>
      </form>
    </PermalinkMain>
  );
}

function PermalinkMain({ children }: { children: React.ReactNode }) {
  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help="Permalink Settings control how public Post, Page, Category, and Tag addresses are formed for the current Site." />
      <AdminPageHeader title="Permalink Settings" />
      {children}
    </main>
  );
}

function SettingsRow({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-[var(--border)] py-3 last:border-b-0 sm:grid-cols-[180px_minmax(0,1fr)] sm:items-start sm:gap-4">
      <label className="pt-2 font-semibold" htmlFor={htmlFor}>{label}</label>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function ExampleText({ children }: { children: React.ReactNode }) {
  return <p className="mt-1 break-all text-[12px] text-[var(--text-secondary)]">Example: <code className="text-[var(--teal-700)]">{children}</code></p>;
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
