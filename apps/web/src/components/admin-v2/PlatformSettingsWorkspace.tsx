'use client';

import {
  ApiError,
  usePlatformSettings,
  useUpdatePlatformSettings,
} from '@alumnicommons/api-client';
import { Button, ErrorState, Input } from '@alumnicommons/ui';
import { useEffect, useId, useState } from 'react';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';

export function PlatformSettingsWorkspace() {
  const settings = usePlatformSettings({ retry: false });
  const updateSettings = useUpdatePlatformSettings();
  const inputId = useId();
  const helpId = useId();
  const [draftURL, setDraftURL] = useState<string | null>(null);
  const [baselineURL, setBaselineURL] = useState<string | null>(null);

  const savedURL = settings.data?.platform_url ?? '';
  const platformURL = draftURL ?? savedURL;
  const dirty = draftURL !== null && draftURL.trim() !== (baselineURL ?? savedURL);
  const conflict = dirty && baselineURL !== null && savedURL !== baselineURL;
  const savePermissionDenied =
    updateSettings.error instanceof ApiError && updateSettings.error.status === 403;

  useEffect(() => {
    if (!dirty) {
      return;
    }

    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const confirmInternalNavigation = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const anchor = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
      if (!anchor || anchor.download || anchor.target === '_blank') {
        return;
      }
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin !== window.location.origin) {
        return;
      }
      if (!window.confirm('Discard unsaved Platform URL changes?')) {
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

  if (settings.isLoading) {
    return (
      <SettingsMain>
        <p
          className="border-l-4 border-[var(--teal-600)] bg-white p-3 text-sm text-[var(--text-secondary)]"
          aria-live="polite"
        >
          Loading settings…
        </p>
      </SettingsMain>
    );
  }

  if (settings.error instanceof ApiError && settings.error.status === 403) {
    return (
      <SettingsMain>
        <section className="max-w-2xl border border-[var(--border-strong)] bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Platform access required
          </h2>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Only a Platform administrator can change these settings.
          </p>
        </section>
      </SettingsMain>
    );
  }

  if (settings.error || !settings.data) {
    return (
      <SettingsMain>
        <div className="max-w-2xl">
          <ErrorState
            title="Settings unavailable"
            onRetry={() => settings.refetch()}
          />
        </div>
      </SettingsMain>
    );
  }

  let status = savedURL || updateSettings.isSuccess ? 'Saved' : 'Not configured';
  if (dirty) {
    status = 'Unsaved changes';
  }
  if (updateSettings.error) {
    status = 'Save failed';
  }
  if (conflict) {
    status = 'Conflict';
  }
  if (savePermissionDenied) {
    status = 'Access required';
  }
  if (updateSettings.isPending) {
    status = 'Saving…';
  }

  return (
    <SettingsMain>
      <form
        className="max-w-2xl border border-[var(--border-strong)] bg-white shadow-sm"
        aria-busy={updateSettings.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (!dirty || conflict || updateSettings.isPending) {
            return;
          }
          updateSettings.mutate(
            { platform_url: platformURL.trim() },
            {
              onSuccess: () => {
                setDraftURL(null);
                setBaselineURL(null);
              },
            },
          );
        }}
      >
        <div className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-2.5">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">General</h2>
          <span
            className={`text-xs font-semibold ${
              conflict || updateSettings.error
                ? 'text-red-700'
                : dirty
                  ? 'text-amber-700'
                  : 'text-emerald-700'
            }`}
            role="status"
            aria-live="polite"
          >
            {status}
          </span>
        </div>

        <div className="p-4 sm:p-5">
          <label
            className="block text-sm font-semibold text-[var(--text-primary)]"
            htmlFor={inputId}
          >
            Platform URL
          </label>
          <Input
            id={inputId}
            className="mt-2 h-11 w-full font-mono text-sm sm:h-10"
            aria-describedby={helpId}
            autoComplete="url"
            disabled={updateSettings.isPending}
            inputMode="url"
            maxLength={2300}
            placeholder="https://new.alumnicommons.com"
            required
            type="url"
            value={platformURL}
            onChange={(event) => {
              if (draftURL === null) {
                setBaselineURL(savedURL);
              }
              setDraftURL(event.target.value);
              updateSettings.reset();
            }}
          />
          <p id={helpId} className="mt-2 text-sm leading-5 text-[var(--text-secondary)]">
            The canonical Platform address used for landing pages and Platform navigation. Enter the root HTTPS URL without a path, query, or fragment.
          </p>

          {conflict && (
            <div className="mt-4 border-l-4 border-red-600 bg-red-50 p-3 text-sm text-red-800" role="alert">
              <p className="font-semibold">This setting changed while you were editing.</p>
              <p className="mt-1">Reload the saved value before making another change.</p>
              <Button
                className="mt-3 h-11 sm:h-10"
                type="button"
                variant="outline"
                onClick={() => {
                  setDraftURL(null);
                  setBaselineURL(null);
                  updateSettings.reset();
                }}
              >
                Reload saved value
              </Button>
            </div>
          )}

          {savePermissionDenied && !conflict && (
            <p className="mt-4 border-l-4 border-red-600 bg-red-50 p-3 text-sm text-red-800" role="alert">
              <strong>Platform access required.</strong> Your access changed before this setting could be saved.
            </p>
          )}

          {updateSettings.error && !savePermissionDenied && !conflict && (
            <p className="mt-4 border-l-4 border-red-600 bg-red-50 p-3 text-sm text-red-800" role="alert">
              <strong>Could not save settings.</strong> Check the URL and try again.
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[var(--border)] pt-4">
            <Button
              className="h-11 sm:h-10"
              disabled={!dirty || conflict || updateSettings.isPending}
              type="submit"
            >
              {updateSettings.isPending ? 'Saving…' : 'Save changes'}
            </Button>
            {dirty && !conflict && !updateSettings.isPending && (
              <button
                className="min-h-11 px-2 text-sm text-[var(--teal-700)] hover:underline sm:min-h-10"
                type="button"
                onClick={() => {
                  setDraftURL(null);
                  setBaselineURL(null);
                  updateSettings.reset();
                }}
              >
                Discard changes
              </button>
            )}
          </div>
        </div>
      </form>
    </SettingsMain>
  );
}

function SettingsMain({ children }: { children: React.ReactNode }) {
  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help="Set the single canonical Platform address used for landing pages and Platform navigation. Sign-in remains on each participating Site." />
      <AdminPageHeader
        title="Settings"
        description="Configure the Platform landing and navigation address."
      />
      {children}
    </main>
  );
}
