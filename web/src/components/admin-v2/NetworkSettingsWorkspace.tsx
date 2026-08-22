'use client';

import {
  type NetworkSettings,
  useNetworkSettings,
  useUpdateNetworkSettings,
} from '@alumnicommons/api-client';
import { Button, ErrorState, Input } from '@alumnicommons/ui';
import { useEffect, useState } from 'react';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { useUnsavedChanges } from './useUnsavedChanges';

const timezones = [
  'UTC', 'Asia/Dhaka', 'Asia/Kolkata', 'Asia/Karachi', 'Asia/Kathmandu',
  'Asia/Dubai', 'Asia/Singapore', 'Asia/Tokyo', 'Europe/London',
  'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Denver',
  'America/Los_Angeles', 'Australia/Sydney',
];

export function NetworkSettingsWorkspace() {
  const settings = useNetworkSettings({ retry: false });
  const update = useUpdateNetworkSettings();
  const [draft, setDraft] = useState<NetworkSettings>();

  useEffect(() => {
    if (settings.data && !draft) setDraft(settings.data);
  }, [draft, settings.data]);

  const dirty = Boolean(draft && settings.data && JSON.stringify(draft) !== JSON.stringify(settings.data));

  useUnsavedChanges(dirty && !update.isPending, 'Discard your unsaved Network settings?');

  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help="These defaults apply to the current Network. Individual Sites may provide their own Site settings where supported." />
      <AdminPageHeader title="Network Settings" />
      {settings.error ? (
        <ErrorState title="Network Settings unavailable" onRetry={() => settings.refetch()} />
      ) : !draft ? (
        <p className="py-6 text-[13px] text-[var(--text-secondary)]" aria-live="polite">Loading Network Settings…</p>
      ) : (
        <form
          className="max-w-[900px] text-[13px] text-[var(--text-primary)]"
          aria-busy={update.isPending}
          onSubmit={(event) => {
            event.preventDefault();
            if (!dirty || update.isPending) return;
            update.mutate({
              network_name: draft.network_name.trim(),
              phone: draft.phone.trim(),
              locale: draft.locale,
              timezone: draft.timezone,
            }, { onSuccess: setDraft });
          }}
        >
          {update.isSuccess && !dirty && <Notice tone="success">Settings saved.</Notice>}
          {update.error && <Notice tone="error">Check the settings and try again.</Notice>}
          <SettingsRow label="Network Name" htmlFor="network-name">
            <Input id="network-name" required maxLength={160} className="h-10 w-full max-w-[350px] rounded-[2px] text-[13px]" value={draft.network_name} onChange={(event) => { update.reset(); setDraft({ ...draft, network_name: event.target.value }); }} />
          </SettingsRow>
          <SettingsRow label="Network Phone Number" htmlFor="network-phone">
            <Input id="network-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={16} placeholder="+8801234567890" className="h-10 w-full max-w-[350px] rounded-[2px] text-[13px]" value={draft.phone} onChange={(event) => { update.reset(); setDraft({ ...draft, phone: event.target.value }); }} />
            <p className="mt-1 text-xs text-[var(--text-secondary)]">Optional. Use international format, beginning with + and the country code.</p>
          </SettingsRow>
          <SettingsRow label="Network Language" htmlFor="network-language">
            <select id="network-language" className="h-10 w-[262px] rounded-[2px] border border-[var(--border-strong)] bg-white px-2" value={draft.locale} onChange={(event) => { update.reset(); setDraft({ ...draft, locale: event.target.value }); }}>
              {draft.locale !== 'en' && <option value={draft.locale}>{draft.locale}</option>}
              <option value="en">English (United States)</option>
            </select>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">New Site forms start with this language. Existing Sites keep their own Site setting.</p>
          </SettingsRow>
          <SettingsRow label="Timezone" htmlFor="network-timezone">
            <select id="network-timezone" className="h-10 w-[220px] rounded-[2px] border border-[var(--border-strong)] bg-white px-2" value={draft.timezone} onChange={(event) => { update.reset(); setDraft({ ...draft, timezone: event.target.value }); }}>
              {!timezones.includes(draft.timezone) && <option value={draft.timezone}>{draft.timezone}</option>}
              {timezones.map((timezone) => <option key={timezone} value={timezone}>{timezone.replaceAll('_', ' ')}</option>)}
            </select>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">New Site forms start with this timezone. Existing Sites keep their own Site setting.</p>
          </SettingsRow>
          <div className="mt-6 border-t border-[var(--border)] pt-4">
            <Button type="submit" size="sm" className="rounded-[2px]" disabled={!dirty || update.isPending}>{update.isPending ? 'Saving…' : 'Save Changes'}</Button>
          </div>
        </form>
      )}
    </main>
  );
}

function SettingsRow({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return <div className="grid border-b border-[var(--border)] py-4 sm:grid-cols-[190px_minmax(0,1fr)] sm:gap-6"><label htmlFor={htmlFor} className="mb-2 font-semibold sm:mb-0 sm:pt-2">{label}</label><div>{children}</div></div>;
}

function Notice({ tone, children }: { tone: 'success' | 'error'; children: React.ReactNode }) {
  return <p role={tone === 'error' ? 'alert' : 'status'} className={`mb-4 border-l-4 px-3 py-2 ${tone === 'error' ? 'border-red-600 bg-red-50 text-red-900' : 'border-emerald-600 bg-emerald-50 text-emerald-900'}`}>{children}</p>;
}
