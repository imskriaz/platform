'use client';

import type {
  NetworkAdminUser,
  NetworkAdminUserSummary,
  PlatformUser,
  PlatformUserSummary,
} from '@alumnicommons/api-client';
import {
  useNetworkAdminUser,
  useNetworkAdminUsers,
  usePlatformUser,
  usePlatformUsers,
} from '@alumnicommons/api-client';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorState,
} from '@alumnicommons/ui';
import { useRef, useState } from 'react';
import { buildNetworkUserCSV, buildPlatformUserCSV } from '../../lib/userCSV';
import { AdminListEmpty, AdminListPagination, AdminListSearch, AdminListToolbar } from './AdminList';
import { AdminWorkspace } from './AdminWorkspace';

const pageSize = 50;

type UserRow = {
  id: string;
  name: string;
  email: string;
  username?: string;
  role: string;
  status: string;
  count?: number;
  date: string;
};

export function PlatformUsersWorkspace() {
  const [offset, setOffset] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');
  const [notice, setNotice] = useState('');
  const [detailId, setDetailId] = useState('');
  const detailTriggerRef = useRef<HTMLButtonElement>(null);
  const users = usePlatformUsers({ limit: pageSize, offset, search });
  const detail = usePlatformUser(detailId);
  const items = users.data?.items ?? [];
  const selectedUsers = items.filter((user) => selectedIds.includes(user.id));

  return (
    <AdminWorkspace
      title="Users"
      description="Manage global user accounts and their Network access."
      help="Platform Users are global identities. Open a user to inspect account details and Network memberships."
      action={null}
      searchControls={
        <AdminListSearch
          label="Users"
          value={searchInput}
          onChange={setSearchInput}
          onSearch={() => {
            setSearch(searchInput.trim());
            setOffset(0);
            setSelectedIds([]);
          }}
        />
      }
      listControls={
        <AdminListToolbar
          label="Users"
          total={users.data?.page.total}
          actions={
            <UserBulkActions
              action={bulkAction}
              selectedCount={selectedUsers.length}
              onActionChange={setBulkAction}
              onApply={() => {
                downloadCSV(buildPlatformUserCSV(selectedUsers), 'platform-users');
                setNotice(exportNotice(selectedUsers.length));
                setBulkAction('');
                setSelectedIds([]);
              }}
            />
          }
        />
      }
    >
      {notice && <AdminNotice message={notice} onDismiss={() => setNotice('')} />}
      {users.isLoading ? (
        <LoadingState message="Loading users…" />
      ) : users.error ? (
        <ErrorState title="Users unavailable" onRetry={() => users.refetch()} />
      ) : items.length === 0 ? (
        <EmptyUsers search={search} onClear={() => {
          setSearch('');
          setSearchInput('');
          setOffset(0);
        }} />
      ) : (
        <UserTable
          kind="platform"
          rows={items.map(platformRow)}
          selectedIds={selectedIds}
          onSelectedIdsChange={setSelectedIds}
          onView={(userId, trigger) => {
            detailTriggerRef.current = trigger;
            setDetailId(userId);
          }}
        />
      )}
      {users.data && users.data.page.total > 0 && (
        <AdminListPagination
          label="Users"
          limit={users.data.page.limit}
          offset={users.data.page.offset}
          total={users.data.page.total}
          onOffsetChange={(nextOffset) => {
            setOffset(nextOffset);
            setSelectedIds([]);
          }}
        />
      )}
      <UserDetailsDialog
        open={detailId !== ''}
        title="User details"
        description="Global identity and Network memberships."
        triggerRef={detailTriggerRef}
        onClose={() => setDetailId('')}
      >
        {detail.isLoading ? (
          <LoadingState message="Loading user details…" />
        ) : detail.error || !detail.data ? (
          <ErrorState title="User details unavailable" onRetry={() => detail.refetch()} />
        ) : (
          <PlatformUserDetails user={detail.data} />
        )}
      </UserDetailsDialog>
    </AdminWorkspace>
  );
}

export function NetworkUsersWorkspace() {
  const [offset, setOffset] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');
  const [notice, setNotice] = useState('');
  const [detailId, setDetailId] = useState('');
  const detailTriggerRef = useRef<HTMLButtonElement>(null);
  const users = useNetworkAdminUsers({ limit: pageSize, offset, search });
  const detail = useNetworkAdminUser(detailId);
  const items = users.data?.items ?? [];
  const selectedUsers = items.filter((user) => selectedIds.includes(user.id));

  return (
    <AdminWorkspace
      title="Users"
      description="Manage users who belong to this Network."
      help="This list is limited to the Network resolved from the current domain. Open a user to inspect identity and membership details."
      action={null}
      searchControls={
        <AdminListSearch
          label="Users"
          value={searchInput}
          onChange={setSearchInput}
          onSearch={() => {
            setSearch(searchInput.trim());
            setOffset(0);
            setSelectedIds([]);
          }}
        />
      }
      listControls={
        <AdminListToolbar
          label="Users"
          total={users.data?.page.total}
          actions={
            <UserBulkActions
              action={bulkAction}
              selectedCount={selectedUsers.length}
              onActionChange={setBulkAction}
              onApply={() => {
                downloadCSV(buildNetworkUserCSV(selectedUsers), 'network-users');
                setNotice(exportNotice(selectedUsers.length));
                setBulkAction('');
                setSelectedIds([]);
              }}
            />
          }
        />
      }
    >
      {notice && <AdminNotice message={notice} onDismiss={() => setNotice('')} />}
      {users.isLoading ? (
        <LoadingState message="Loading users…" />
      ) : users.error ? (
        <ErrorState title="Users unavailable" onRetry={() => users.refetch()} />
      ) : items.length === 0 ? (
        <EmptyUsers search={search} onClear={() => {
          setSearch('');
          setSearchInput('');
          setOffset(0);
        }} />
      ) : (
        <UserTable
          kind="network"
          rows={items.map(networkRow)}
          selectedIds={selectedIds}
          onSelectedIdsChange={setSelectedIds}
          onView={(userId, trigger) => {
            detailTriggerRef.current = trigger;
            setDetailId(userId);
          }}
        />
      )}
      {users.data && users.data.page.total > 0 && (
        <AdminListPagination
          label="Users"
          limit={users.data.page.limit}
          offset={users.data.page.offset}
          total={users.data.page.total}
          onOffsetChange={(nextOffset) => {
            setOffset(nextOffset);
            setSelectedIds([]);
          }}
        />
      )}
      <UserDetailsDialog
        open={detailId !== ''}
        title="Network user details"
        description="Identity and membership in the current Network."
        triggerRef={detailTriggerRef}
        onClose={() => setDetailId('')}
      >
        {detail.isLoading ? (
          <LoadingState message="Loading user details…" />
        ) : detail.error || !detail.data ? (
          <ErrorState title="User details unavailable" onRetry={() => detail.refetch()} />
        ) : (
          <NetworkUserDetails user={detail.data} />
        )}
      </UserDetailsDialog>
    </AdminWorkspace>
  );
}

function UserTable({
  kind,
  rows,
  selectedIds,
  onSelectedIdsChange,
  onView,
}: {
  kind: 'network' | 'platform';
  rows: UserRow[];
  selectedIds: string[];
  onSelectedIdsChange: (ids: string[]) => void;
  onView: (userId: string, trigger: HTMLButtonElement) => void;
}) {
  const pageIds = rows.map((row) => row.id);
  const selectedOnPage = pageIds.filter((id) => selectedIds.includes(id));
  const allSelected = rows.length > 0 && selectedOnPage.length === rows.length;
  const someSelected = selectedOnPage.length > 0 && !allSelected;
  return (
    <div className="overflow-x-auto border border-[var(--border-strong)] bg-white shadow-sm">
      <table className="w-full min-w-[360px] table-fixed text-left text-sm md:min-w-[780px]">
        <caption className="sr-only">
          {kind === 'platform' ? 'Platform users' : 'Users in the current Network'}
        </caption>
        <thead className="border-b border-[var(--border-strong)] bg-white text-xs font-semibold text-[var(--text-secondary)]">
          <tr>
            <th className="w-10 px-1" scope="col">
              <label className="grid min-h-11 place-items-center sm:min-h-9">
                <span className="sr-only">Select all Users on this page</span>
                <input
                  ref={(input) => {
                    if (input) input.indeterminate = someSelected;
                  }}
                  aria-label="Select all Users on this page"
                  checked={allSelected}
                  className="size-4 accent-[var(--teal-600)]"
                  type="checkbox"
                  onChange={(event) => onSelectedIdsChange(event.target.checked ? pageIds : [])}
                />
              </label>
            </th>
            <th className="w-[52%] px-2 py-1.5 md:w-[28%]" scope="col">Name</th>
            <th className="hidden w-[27%] px-2 py-1.5 md:table-cell" scope="col">Email</th>
            <th className="w-[24%] px-2 py-1.5 md:w-[17%]" scope="col">Role</th>
            <th className="hidden w-[12%] px-2 py-1.5 text-center sm:table-cell" scope="col">
              {kind === 'platform' ? 'Networks' : 'Status'}
            </th>
            <th className="hidden w-[16%] px-2 py-1.5 lg:table-cell" scope="col">
              {kind === 'platform' ? 'Status' : 'Joined'}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              className="group border-t border-[var(--border)] even:bg-slate-50/60 hover:bg-[var(--accent-subtle)] focus-within:bg-[var(--accent-subtle)]"
            >
              <td className="px-1 align-middle">
                <label className="grid min-h-11 place-items-center sm:min-h-10">
                  <span className="sr-only">Select {row.name}</span>
                  <input
                    aria-label={`Select ${row.name}`}
                    checked={selectedIds.includes(row.id)}
                    className="size-4 accent-[var(--teal-600)]"
                    type="checkbox"
                    onChange={(event) =>
                      onSelectedIdsChange(
                        event.target.checked
                          ? [...selectedIds, row.id]
                          : selectedIds.filter((id) => id !== row.id),
                      )
                    }
                  />
                </label>
              </td>
              <td className="px-2 py-1.5 align-middle sm:relative sm:pr-14">
                <button
                  type="button"
                  className="min-h-11 w-full min-w-0 overflow-hidden text-left font-semibold leading-5 text-[var(--teal-700)] hover:underline sm:min-h-9"
                  onClick={(event) => onView(row.id, event.currentTarget)}
                >
                  <span className="block">{row.name}</span>
                  <span className="block truncate text-xs font-normal text-[var(--text-secondary)] md:hidden">
                    {row.username ? `@${row.username} · ` : ''}{row.email}
                  </span>
                </button>
                <button
                  type="button"
                  className="hidden min-h-9 text-xs text-[var(--teal-700)] hover:underline sm:absolute sm:right-2 sm:top-1/2 sm:block sm:-translate-y-1/2 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
                  onClick={(event) => onView(row.id, event.currentTarget)}
                >
                  View
                </button>
              </td>
              <td className="hidden truncate px-2 py-1.5 align-middle md:table-cell">
                <a className="text-[var(--teal-700)] hover:underline" href={`mailto:${row.email}`}>
                  {row.email}
                </a>
              </td>
              <td className="px-2 py-1.5 align-middle capitalize">{row.role}</td>
              <td className="hidden px-2 py-1.5 text-center align-middle sm:table-cell">
                {kind === 'platform' ? row.count : <StatusBadge value={row.status} />}
              </td>
              <td className="hidden px-2 py-1.5 align-middle lg:table-cell">
                {kind === 'platform' ? <StatusBadge value={row.status} /> : formatDate(row.date)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function UserBulkActions({
  action,
  selectedCount,
  onActionChange,
  onApply,
}: {
  action: string;
  selectedCount: number;
  onActionChange: (value: string) => void;
  onApply: () => void;
}) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <label className="sr-only" htmlFor="user-bulk-action">Bulk action</label>
      <select
        id="user-bulk-action"
        className="h-11 min-w-0 border border-[var(--border-strong)] bg-white px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)] sm:h-9 sm:w-44"
        value={action}
        onChange={(event) => onActionChange(event.target.value)}
      >
        <option value="">Bulk actions</option>
        <option value="export">Export selected</option>
      </select>
      <Button
        className="h-11 rounded-none px-3 sm:h-9"
        disabled={action !== 'export' || selectedCount === 0}
        type="button"
        variant="outline"
        onClick={onApply}
      >
        Apply
      </Button>
      {selectedCount > 0 && (
        <span className="hidden whitespace-nowrap text-xs text-[var(--text-secondary)] lg:inline">
          {selectedCount} selected
        </span>
      )}
    </div>
  );
}

function UserDetailsDialog({
  open,
  title,
  description,
  triggerRef,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          triggerRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogBody className="max-h-[65vh] overflow-y-auto">{children}</DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PlatformUserDetails({ user }: { user: PlatformUser }) {
  return (
    <div className="space-y-4">
      <IdentityDetails
        name={user.display_name}
        email={user.email}
        phone={user.phone}
        status={user.status}
        locale={user.locale}
        timezone={user.timezone}
        accessLabel={user.platform_admin ? 'Platform Admin' : 'User'}
        verifiedAt={user.email_verified_at}
      />
      <section>
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Network memberships</h3>
        {user.memberships.length === 0 ? (
          <p className="mt-1 text-sm text-[var(--text-secondary)]">No Network memberships.</p>
        ) : (
          <div className="mt-2 overflow-x-auto border border-[var(--border)]">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead className="bg-slate-50 text-[var(--text-secondary)]">
                <tr><th className="px-2 py-2">Network</th><th className="px-2 py-2">Username</th><th className="px-2 py-2">Role</th><th className="px-2 py-2">Status</th><th className="px-2 py-2">Joined</th></tr>
              </thead>
              <tbody>
                {user.memberships.map((membership) => (
                  <tr key={membership.network_id} className="border-t border-[var(--border)]">
                    <td className="px-2 py-2 font-medium">{membership.network_name}</td>
                    <td className="px-2 py-2">@{membership.member_slug}</td>
                    <td className="px-2 py-2">{displayRole(membership.role)}</td>
                    <td className="px-2 py-2"><StatusBadge value={membership.status} /></td>
                    <td className="px-2 py-2">{formatDate(membership.joined_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="text-xs text-[var(--text-muted)]">
        Registered {formatDate(user.created_at)} · Updated {formatDate(user.updated_at)}
      </p>
    </div>
  );
}

function NetworkUserDetails({ user }: { user: NetworkAdminUser }) {
  return (
    <div className="space-y-4">
      <IdentityDetails
        name={user.display_name}
        email={user.email}
        phone={user.phone}
        status={user.global_status}
        locale={user.locale}
        timezone={user.timezone}
        accessLabel={displayRole(user.role)}
        verifiedAt={user.email_verified_at}
      />
      <section className="border-t border-[var(--border)] pt-3">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Current Network membership</h3>
        <dl className="mt-2 grid gap-x-5 gap-y-3 text-sm sm:grid-cols-2">
          <Detail label="Username" value={`@${user.member_slug}`} />
          <Detail label="Role" value={displayRole(user.role)} />
          <Detail label="Membership status" value={capitalize(user.status)} />
          <Detail label="Joined" value={formatDate(user.joined_at)} />
        </dl>
      </section>
    </div>
  );
}

function IdentityDetails({
  name,
  email,
  phone,
  status,
  locale,
  timezone,
  accessLabel,
  verifiedAt,
}: {
  name: string;
  email: string;
  phone: string | null;
  status: string;
  locale: string;
  timezone: string;
  accessLabel: string;
  verifiedAt: string | null;
}) {
  return (
    <section>
      <h3 className="text-base font-semibold text-[var(--text-primary)]">{name}</h3>
      <dl className="mt-3 grid gap-x-5 gap-y-3 text-sm sm:grid-cols-2">
        <Detail label="Email" value={email} href={`mailto:${email}`} />
        <Detail label="Phone" value={phone ?? 'Not provided'} href={phone ? `tel:${phone}` : undefined} />
        <Detail label="Account status" value={capitalize(status)} />
        <Detail label="Role" value={accessLabel} />
        <Detail label="Locale" value={locale} />
        <Detail label="Timezone" value={timezone} />
        <Detail label="Email verified" value={verifiedAt ? formatDate(verifiedAt) : 'Not verified'} />
      </dl>
    </section>
  );
}

function Detail({ label, value, href }: { label: string; value: string; href?: string }) {
  return (
    <div>
      <dt className="text-xs font-medium text-[var(--text-secondary)]">{label}</dt>
      <dd className="mt-0.5 break-words text-[var(--text-primary)]">
        {href ? <a className="text-[var(--teal-700)] hover:underline" href={href}>{value}</a> : value}
      </dd>
    </div>
  );
}

function StatusBadge({ value }: { value: string }) {
  const active = value === 'active';
  return (
    <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${
      active
        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
        : value === 'blocked'
          ? 'border-red-300 bg-red-50 text-red-800'
          : 'border-slate-300 bg-slate-50 text-slate-700'
    }`}>
      {capitalize(value)}
    </span>
  );
}

function LoadingState({ message }: { message: string }) {
  return <p className="border border-[var(--border)] bg-white p-4 text-sm text-[var(--text-secondary)]" role="status">{message}</p>;
}

function EmptyUsers({ search, onClear }: { search: string; onClear: () => void }) {
  return (
    <AdminListEmpty
      title="No users found"
      description={search ? 'No users match this search.' : 'Users will appear here when accounts are available.'}
      action={search ? { label: 'Clear search', onClick: onClear } : undefined}
    />
  );
}

function AdminNotice({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-3 border border-[var(--border-strong)] border-l-4 border-l-emerald-600 bg-white px-3 py-2 text-sm shadow-sm" role="status">
      <p>{message}</p>
      <button type="button" className="min-h-11 px-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:min-h-9" onClick={onDismiss}>Dismiss</button>
    </div>
  );
}

function platformRow(user: PlatformUserSummary): UserRow {
  return {
    id: user.id,
    name: user.display_name,
    email: user.email,
    role: user.platform_admin ? 'Platform Admin' : 'User',
    status: user.status,
    count: user.membership_count,
    date: user.created_at,
  };
}

function networkRow(user: NetworkAdminUserSummary): UserRow {
  return {
    id: user.id,
    name: user.display_name,
    email: user.email,
    username: user.member_slug,
    role: displayRole(user.role),
    status: user.status,
    date: user.joined_at,
  };
}

function displayRole(role: string): string {
  if (role === 'platform_admin') return 'Platform Admin';
  if (role === 'network_admin') return 'Network Admin';
  if (role === 'admin') return 'Admin';
  if (role === 'guest') return 'Guest';
  return 'User';
}

function downloadCSV(csv: string, name: string) {
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function exportNotice(count: number) {
  return `${count} ${count === 1 ? 'User' : 'Users'} exported.`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value));
}

function capitalize(value: string) {
  return value ? `${value[0].toUpperCase()}${value.slice(1)}` : value;
}
