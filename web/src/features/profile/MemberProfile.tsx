'use client';

import { ApiError, useMemberProfile } from '@platform/api-client';
import { EmptyState, ErrorState, LoadingState, PermissionState } from '@platform/ui';
import { ArrowLeft } from 'lucide-react';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { LoginRedirect } from '@/components/LoginRedirect';
import { SitePageChrome } from '@/components/SiteChrome';
import { usePublicLocalization } from '@/components/PublicLocalization';
import { useSiteTheme } from '@/themes/useSiteTheme';
import { memberInitials } from './memberDirectoryModel';

export function MemberProfile({ memberId }: { memberId: string }) {
  const theme = useSiteTheme();
  const { translate: __ } = usePublicLocalization();
  const profile = useMemberProfile(memberId);
  const error = profile.error instanceof ApiError ? profile.error : undefined;

  if (error?.status === 401) return <LoginRedirect next={`/members/${encodeURIComponent(memberId)}`} />;

  return (
    <SitePageChrome>
      <theme.Page title={profile.data?.display_name ?? __('Member profile')} description={profile.data ? `@${profile.data.member_slug}` : undefined}>
        <Link href="/members" className="mb-[var(--site-component-gap)] inline-flex items-center gap-2 text-sm font-semibold text-[var(--site-primary)] underline-offset-2 hover:underline focus-visible:underline">
          <ArrowLeft aria-hidden="true" className="size-4" />
          {__('Back to members')}
        </Link>
        {profile.isLoading ? (
          <LoadingState message={__('Loading member profile...')} />
        ) : error?.status === 403 ? (
          <PermissionState title={__('Member profile unavailable')} description={__('Your account cannot view this profile.')} />
        ) : error?.status === 404 ? (
          <EmptyState title={__('Member profile unavailable')} description={__('This member is no longer active in this Network.')} />
        ) : profile.error ? (
          <ErrorState title={__('Member profile unavailable')} onRetry={() => profile.refetch()} />
        ) : profile.data ? (
          <>
            <div className="flex items-center gap-3 border-y border-[var(--site-border)] py-5">
              <span className="grid size-14 shrink-0 place-items-center rounded-[var(--site-control-radius)] bg-[var(--site-primary)] text-base font-semibold text-[var(--site-on-primary)]" aria-hidden="true">
                {memberInitials(profile.data.display_name)}
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold text-[var(--site-text)]">{profile.data.display_name}</h2>
                <p className="truncate text-sm text-[var(--site-muted-text)]">@{profile.data.member_slug}</p>
              </div>
            </div>
            {profile.data.fields.length === 0 ? (
              <EmptyState title={__('No profile details shared')} description={__('This member has not shared any additional details with this Network.')} />
            ) : (
              <dl className="divide-y divide-[var(--site-border)] border-b border-[var(--site-border)]">
                {profile.data.fields.map((field, index) => (
                  <div key={`${field.field_key}-${field.occurrence_path.join('.')}-${index}`} className="grid gap-1 py-4 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] sm:gap-4">
                    <dt className="text-sm font-semibold text-[var(--site-muted-text)]">{field.label}</dt>
                    <dd className="min-w-0 break-words text-sm text-[var(--site-text)]">{formatValue(field.value)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </>
        ) : null}
      </theme.Page>
    </SitePageChrome>
  );
}

function formatValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(formatValue).join(', ');
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}
