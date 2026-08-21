'use client';

import {
  ApiError,
  type SiteSettings,
  type UpdateSiteSettingsInput,
  useAdminEnvironment,
  useSiteSettings,
  useUpdateSiteSettings,
} from '@alumnicommons/api-client';
import { Button, cn, ErrorState, Input, LoadingState } from '@alumnicommons/ui';
import {
  ChevronDown,
  ExternalLink,
  ImageIcon,
  Monitor,
  RotateCcw,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AssetPickerDialog } from './AssetPickerDialog';

/**
 * A focused, WordPress-style live customisation surface. Only identity values
 * backed by the canonical Site settings contract are editable here.
 */
export function CustomiserWorkspace() {
  const environment = useAdminEnvironment();
  const settings = useSiteSettings();
  const updateSettings = useUpdateSiteSettings();
  const [draft, setDraft] = useState<UpdateSiteSettingsInput | null>(null);
  const [draftIconURL, setDraftIconURL] = useState<string | null>(null);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [savedPreviewKey, setSavedPreviewKey] = useState(0);
  const [previewMode, setPreviewMode] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const iconButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (settings.data && draft === null) {
      setDraft(toUpdateInput(settings.data));
      setDraftIconURL(settings.data.icon_url);
    }
  }, [draft, settings.data]);

  const savedInput = useMemo(
    () => settings.data ? toUpdateInput(settings.data) : null,
    [settings.data],
  );
  const dirty = Boolean(draft && savedInput && JSON.stringify(draft) !== JSON.stringify(savedInput));

  useEffect(() => {
    if (!dirty) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault();
    const confirmInternalNavigation = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
      if (!anchor || anchor.target === '_blank') return;
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin !== window.location.origin) return;
      if (!window.confirm('Discard unpublished Site identity changes?')) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener('beforeunload', warnBeforeLeaving);
    document.addEventListener('click', confirmInternalNavigation, true);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeLeaving);
      document.removeEventListener('click', confirmInternalNavigation, true);
    };
  }, [dirty]);

  if (settings.isLoading || environment.isLoading) {
    return <CustomiserState><LoadingState message="Loading Customiser…" /></CustomiserState>;
  }
  if (settings.error || environment.error || !settings.data || !environment.data || !draft) {
    return (
      <CustomiserState>
        <ErrorState
          title="Customiser unavailable"
          onRetry={() => Promise.all([settings.refetch(), environment.refetch()])}
        />
      </CustomiserState>
    );
  }

  const permissionDenied = updateSettings.error instanceof ApiError && updateSettings.error.status === 403;
  const siteName = draft.site_title.trim() || settings.data.site_title;

  return (
    <main
      id="admin-main"
      tabIndex={-1}
      className="grid min-h-screen bg-white lg:grid-cols-[300px_minmax(0,1fr)]"
    >
      <form
        className="flex min-h-0 flex-col border-r border-[var(--border-strong)] bg-[#f0f0f1]"
        aria-busy={updateSettings.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (!dirty || updateSettings.isPending) return;
          updateSettings.mutate(draft, {
            onSuccess: (saved) => {
              setDraft(toUpdateInput(saved));
              setDraftIconURL(saved.icon_url);
              setSavedPreviewKey((key) => key + 1);
            },
          });
        }}
      >
        <header className="flex h-[46px] items-center border-b border-[var(--border-strong)] bg-white">
          <Link
            href="/admin"
            className="grid h-[45px] w-12 shrink-0 place-items-center border-r border-[var(--border)] text-[var(--text-secondary)] hover:bg-slate-50 hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--teal-600)]"
            aria-label="Close Customiser"
          >
            <X size={18} aria-hidden="true" />
          </Link>
          <div className="min-w-0 flex-1 px-3">
            <span className="block text-[11px] leading-4 text-[var(--text-secondary)]">You are customising</span>
            <h1 className="block truncate text-sm font-semibold text-[var(--text-primary)]">{siteName}</h1>
          </div>
          <Button
            type="submit"
            size="sm"
            className="mr-3 rounded-none"
            disabled={!dirty || updateSettings.isPending}
          >
            {updateSettings.isPending ? 'Publishing…' : dirty ? 'Publish' : 'Published'}
          </Button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <details open className="group border-b border-[var(--border-strong)] bg-white">
            <summary className="flex h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-semibold text-[var(--text-primary)] hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--teal-600)]">
              Site Identity
              <ChevronDown className="transition-transform group-open:rotate-180" size={17} aria-hidden="true" />
            </summary>
            <div className="space-y-4 border-t border-[var(--border)] p-4">
              <label className="block text-sm font-medium text-[var(--text-primary)]" htmlFor="customiser-site-title">
                Site Title
                <Input
                  id="customiser-site-title"
                  className="mt-1.5 h-10 rounded-none bg-white"
                  maxLength={160}
                  required
                  value={draft.site_title}
                  onChange={(event) => {
                    setDraft({ ...draft, site_title: event.target.value });
                    updateSettings.reset();
                  }}
                />
              </label>

              <label className="block text-sm font-medium text-[var(--text-primary)]" htmlFor="customiser-tagline">
                Tagline
                <Input
                  id="customiser-tagline"
                  className="mt-1.5 h-10 rounded-none bg-white"
                  maxLength={240}
                  value={draft.tagline}
                  onChange={(event) => {
                    setDraft({ ...draft, tagline: event.target.value });
                    updateSettings.reset();
                  }}
                />
              </label>

              <section aria-labelledby="customiser-site-icon">
                <h2 id="customiser-site-icon" className="text-sm font-medium text-[var(--text-primary)]">Site Icon</h2>
                <div className="mt-1.5 flex items-center gap-3 border border-[var(--border)] bg-slate-50 p-3">
                  {draftIconURL ? (
                    // The backend validates that the icon is a current-Site image asset.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className="size-12 object-cover" src={draftIconURL} alt="" />
                  ) : (
                    <span className="grid size-12 place-items-center border border-dashed border-slate-300 bg-white text-slate-400">
                      <ImageIcon size={20} aria-hidden="true" />
                    </span>
                  )}
                  <div className="min-w-0 text-xs leading-5 text-[var(--text-secondary)]">
                    <p>{draftIconURL ? 'Site icon selected' : 'No Site icon selected'}</p>
                    <button
                      ref={iconButtonRef}
                      type="button"
                      className="min-h-9 text-[var(--teal-700)] hover:underline"
                      onClick={() => setIconPickerOpen(true)}
                    >
                      {draft.icon_asset_id ? 'Change Site Icon' : 'Choose Site Icon'}
                    </button>
                  </div>
                </div>
              </section>

              {updateSettings.error && (
                <p className="border-l-4 border-red-600 bg-red-50 p-3 text-sm text-red-800" role="alert">
                  {permissionDenied
                    ? 'Your Site administration access changed before these settings could be saved.'
                    : 'The Site identity could not be saved. Check the values and try again.'}
                </p>
              )}

              {dirty && (
                <button
                  type="button"
                  className="inline-flex min-h-10 items-center gap-1.5 text-sm text-[var(--teal-700)] hover:underline"
                  onClick={() => {
                    setDraft(savedInput);
                    setDraftIconURL(settings.data.icon_url);
                    updateSettings.reset();
                  }}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  Discard changes
                </button>
              )}
            </div>
          </details>
        </div>

        <footer
          className="flex h-[45px] items-center justify-center gap-1 border-t border-[var(--border-strong)] bg-white px-3"
          aria-label="Preview size"
        >
          <PreviewModeButton
            active={previewMode === 'desktop'}
            label="Desktop preview"
            onClick={() => setPreviewMode('desktop')}
          >
            <Monitor size={17} aria-hidden="true" />
          </PreviewModeButton>
          <PreviewModeButton
            active={previewMode === 'tablet'}
            label="Tablet preview"
            onClick={() => setPreviewMode('tablet')}
          >
            <Tablet size={17} aria-hidden="true" />
          </PreviewModeButton>
          <PreviewModeButton
            active={previewMode === 'mobile'}
            label="Mobile preview"
            onClick={() => setPreviewMode('mobile')}
          >
            <Smartphone size={17} aria-hidden="true" />
          </PreviewModeButton>
        </footer>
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
          setDraft({ ...draft, icon_asset_id: asset.id });
          setDraftIconURL(asset.content_url);
          updateSettings.reset();
          setIconPickerOpen(false);
        }}
      />

      <section
        className="relative hidden min-h-screen justify-center overflow-hidden bg-slate-200 lg:flex"
        aria-label="Site preview"
      >
        <div
          className={cn(
            'h-screen w-full bg-white shadow-sm transition-[width] duration-200 motion-reduce:transition-none',
            previewMode === 'tablet' && 'max-w-[768px]',
            previewMode === 'mobile' && 'max-w-[390px]',
          )}
        >
          <iframe
            key={savedPreviewKey}
            title={`${settings.data.site_title} preview`}
            src={environment.data.site_url}
            className="size-full border-0 bg-white"
          />
        </div>
        <a
          href={environment.data.site_url}
          target="_blank"
          rel="noreferrer"
          className="absolute right-4 top-4 inline-flex min-h-9 items-center gap-1.5 border border-[var(--border-strong)] bg-white px-3 text-xs font-medium text-[var(--text-primary)] shadow-sm hover:text-[var(--teal-700)]"
        >
          Open Site <ExternalLink size={14} aria-hidden="true" />
        </a>
      </section>
    </main>
  );
}

function PreviewModeButton({
  active,
  children,
  label,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      className={cn(
        'grid size-9 place-items-center text-[var(--text-secondary)] hover:bg-slate-100 hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--teal-600)]',
        active && 'bg-slate-100 text-[var(--teal-700)]',
      )}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function toUpdateInput(settings: SiteSettings): UpdateSiteSettingsInput {
  return {
    site_title: settings.site_title,
    tagline: settings.tagline,
    administration_email: settings.administration_email,
    primary_locale: settings.primary_locale,
    timezone: settings.timezone,
    date_format: settings.date_format,
    icon_asset_id: settings.icon_asset_id,
  };
}

function CustomiserState({ children }: { children: React.ReactNode }) {
  return (
    <main id="admin-main" tabIndex={-1} className="p-4 sm:p-5">
      <div className="max-w-2xl">{children}</div>
    </main>
  );
}
