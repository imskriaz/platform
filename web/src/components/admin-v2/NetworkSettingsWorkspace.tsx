'use client';

import {
  type NetworkSettings,
  useNetworkSettings,
  useUpdateNetworkSettings,
} from '@platform/api-client';
import { AdminFormControl, Button, ErrorState } from '@platform/ui';
import { useEffect, useState } from 'react';
import { text } from '@/lib/text';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { usePrimaryLanguageOptions, useTimeZoneOptions } from './SiteRegionalSelects';
import { networkSettingsFields } from './settingsFieldDefinitions';
import { useUnsavedChanges } from './useUnsavedChanges';
import {
  isNetworkSettingsRevisionConflict,
  networkSettingsChanged,
  networkSettingsInput,
} from './networkSettingsModel';
import { localizeAdminField, useAdminTranslations } from './adminLocalization';

export function NetworkSettingsWorkspace() {
  const __ = useAdminTranslations();
  const settings = useNetworkSettings({ retry: false });
  const update = useUpdateNetworkSettings();
  const [draft, setDraft] = useState<NetworkSettings>();
  const languages = usePrimaryLanguageOptions(draft?.locale ?? 'en');
  const timeZones = useTimeZoneOptions(draft?.timezone ?? 'UTC');

  useEffect(() => {
    if (settings.data && !draft) setDraft(settings.data);
  }, [draft, settings.data]);

  const dirty = Boolean(draft && settings.data && networkSettingsChanged(draft, settings.data));
  const revisionConflict = isNetworkSettingsRevisionConflict(update.error);

  useUnsavedChanges(dirty && !update.isPending, __('Discard your unsaved Network settings?'));

  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help={__('These defaults apply to the current Network. Individual Sites may provide their own Site settings where supported.')} />
      <AdminPageHeader title={__('Network Settings')} />
      {settings.error ? (
        <ErrorState title={__('Network Settings unavailable')} onRetry={() => settings.refetch()} />
      ) : !draft ? (
        <p className="py-6 text-[13px] text-[var(--text-secondary)]" aria-live="polite">{__('Loading Network Settings…')}</p>
      ) : (
        <form
          className="grid min-w-0 grid-cols-12 gap-3 text-[13px] text-[var(--text-primary)]"
          aria-busy={update.isPending}
          onSubmit={(event) => {
            event.preventDefault();
            if (!dirty || update.isPending) return;
            update.mutate(networkSettingsInput(draft), { onSuccess: setDraft });
          }}
        >
          {update.isSuccess && !dirty && <div className="col-span-12"><Notice tone="success">{__('Settings saved.')}</Notice></div>}
          {revisionConflict ? (
            <div className="col-span-12">
              <Notice tone="error">
                <span>{__('The Network settings changed in another session. Load the latest settings before saving again.')}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="ml-3 rounded-[2px] bg-[var(--surface)]"
                  disabled={settings.isFetching}
                  onClick={async () => {
                    const latest = await settings.refetch();
                    if (latest.data) {
                      setDraft(latest.data);
                      update.reset();
                    }
                  }}
                >
                  {__(settings.isFetching ? 'Loading…' : 'Load latest settings')}
                </Button>
              </Notice>
            </div>
          ) : update.error ? (
            <div className="col-span-12"><Notice tone="error">{__('Check the settings and try again.')}</Notice></div>
          ) : null}
          <AdminFormControl
            field={localizeAdminField(networkSettingsFields.network_name, __)}
            value={draft.network_name}
            onChange={(networkName) => {
              update.reset();
              setDraft({ ...draft, network_name: text(networkName) });
            }}
          />
          <AdminFormControl
            field={localizeAdminField(networkSettingsFields.phone, __)}
            value={draft.phone}
            onChange={(phone) => {
              update.reset();
              setDraft({ ...draft, phone: text(phone) });
            }}
          />
          <AdminFormControl
            disabled={languages.loading}
            field={localizeAdminField(networkSettingsFields.locale, __)}
            options={languages.options.map((option) => ({ ...option, label: __(option.label) }))}
            value={draft.locale}
            onChange={(locale) => {
              update.reset();
              setDraft({ ...draft, locale: text(locale) });
            }}
          />
          <AdminFormControl
            disabled={timeZones.loading}
            field={localizeAdminField(networkSettingsFields.timezone, __)}
            options={timeZones.options}
            value={draft.timezone}
            onChange={(timezone) => {
              update.reset();
              setDraft({ ...draft, timezone: text(timezone) });
            }}
          />
          <div className="col-span-12 mt-2 border-t border-[var(--border)] pt-4">
            <Button type="submit" size="sm" className="rounded-[2px]" disabled={!dirty || update.isPending}>{__(update.isPending ? 'Saving…' : 'Save Changes')}</Button>
          </div>
        </form>
      )}
    </main>
  );
}

function Notice({ tone, children }: { tone: 'success' | 'error'; children: React.ReactNode }) {
  return <div role={tone === 'error' ? 'alert' : 'status'} className={`mb-4 border-l-4 px-3 py-2 ${tone === 'error' ? 'border-[var(--danger-border)] bg-[var(--danger-surface)] text-[var(--danger)]' : 'border-[var(--success-border)] bg-[var(--success-surface)] text-[var(--success)]'}`}>{children}</div>;
}
