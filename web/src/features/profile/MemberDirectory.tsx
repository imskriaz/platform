'use client';

import { ApiError, useMembers } from '@platform/api-client';
import { Button, EmptyState, ErrorState, Input, LoadingState, PermissionState } from '@platform/ui';
import { Search, X } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { LoginRedirect } from '@/components/LoginRedirect';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { SitePageChrome } from '@/components/SiteChrome';
import { usePublicLocalization } from '@/components/PublicLocalization';
import { useSiteTheme } from '@/themes/useSiteTheme';
import { memberInitials } from './memberDirectoryModel';
import type { MessageTranslator } from '@/lib/messageTranslator';

const PAGE_SIZE = 24;

export function MemberDirectory() {
  const theme = useSiteTheme();
  const { translate: __ } = usePublicLocalization();
  const [offset, setOffset] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const members = useMembers({ limit: PAGE_SIZE, offset, ...(search ? { search } : {}) });
  const error = members.error instanceof ApiError ? members.error : undefined;

  if (error?.status === 401) return <LoginRedirect next="/members" />;

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(searchInput.trim());
    setOffset(0);
  }

  function clearSearch() {
    setSearchInput('');
    setSearch('');
    setOffset(0);
  }

  const page = members.data?.page;
  const previous = page && page.offset > 0
    ? <Button type="button" variant="outline" disabled={members.isFetching} onClick={() => setOffset(Math.max(0, page.offset - PAGE_SIZE))}>{__('Previous')}</Button>
    : undefined;
  const next = page && page.offset + page.limit < page.total
    ? <Button type="button" variant="outline" disabled={members.isFetching} onClick={() => setOffset(page.offset + page.limit)}>{__('Next')}</Button>
    : undefined;

  return (
    <SitePageChrome>
      <theme.Page title={__('Members')} description={__('Find people in this Network.') }>
        <form className="mb-[var(--site-component-gap)] flex items-end gap-2" role="search" onSubmit={submitSearch}>
          <label className="min-w-0 flex-1 text-sm font-semibold text-[var(--site-text)]" htmlFor="member-search">
            {__('Search members')}
            <Input
              id="member-search"
              className="mt-1 bg-[var(--site-surface)]"
              maxLength={100}
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </label>
          {search && (
            <Button type="button" size="icon" variant="ghost" title={__('Clear search')} onClick={clearSearch}>
              <X aria-hidden="true" className="size-4" />
              <span className="sr-only">{__('Clear search')}</span>
            </Button>
          )}
          <Button type="submit" size="icon" title={__('Search')} disabled={members.isFetching}>
            <Search aria-hidden="true" className="size-4" />
            <span className="sr-only">{__('Search')}</span>
          </Button>
        </form>

        {members.isLoading ? (
          <LoadingState message={__('Loading members...')} />
        ) : error?.status === 403 ? (
          <PermissionState
            title={__('Member directory unavailable')}
            description={__('Your account cannot view this directory.')}
          />
        ) : error?.status === 404 ? (
          <EmptyState
            title={__('Member directory unavailable')}
            description={__('Profiles are not active for this Network.')}
          />
        ) : members.error ? (
          <ErrorState title={__('Members unavailable')} onRetry={() => members.refetch()} />
        ) : members.data?.items.length === 0 ? (
          <EmptyState
            title={search ? __('No members match this search') : __('No members yet')}
            description={search ? __('Try a different name or member ID.') : __('Active Network members will appear here.')}
            action={search ? { label: __('Clear search'), onClick: clearSearch } : undefined}
          />
        ) : (
          <>
            <ul className="divide-y divide-[var(--site-border)] border-y border-[var(--site-border)]" aria-label={__('Network members')}>
              {members.data?.items.map((member) => (
                <li key={member.id} className="flex min-w-0 items-center gap-3 py-4">
                  <span className="grid size-11 shrink-0 place-items-center rounded-[var(--site-control-radius)] bg-[var(--site-primary)] text-sm font-semibold text-[var(--site-on-primary)]" aria-hidden="true">
                    {memberInitials(member.display_name)}
                  </span>
                  <span className="min-w-0">
                    <Link href={`/members/${member.id}`} className="block truncate text-sm font-semibold text-[var(--site-text)] underline-offset-2 hover:underline focus-visible:underline">{member.display_name}</Link>
                    <span className="block truncate text-xs text-[var(--site-muted-text)]">@{member.member_slug}</span>
                  </span>
                </li>
              ))}
            </ul>
            {page && (previous || next) && (
              <theme.Pagination
                label={memberPageLabel(__, page.offset, page.limit, page.total)}
                previous={previous}
                next={next}
              />
            )}
          </>
        )}
      </theme.Page>
    </SitePageChrome>
  );
}

function memberPageLabel(__: MessageTranslator, offset: number, limit: number, total: number): string {
  if (total === 0) return __('0 members');
  const first = offset + 1;
  const last = Math.min(offset + limit, total);
  return __('{first}-{last} of {total}', { first, last, total });
}
