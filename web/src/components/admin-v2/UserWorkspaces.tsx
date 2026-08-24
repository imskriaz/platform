'use client';

import type {
  NetworkAdminUserSummary,
  PlatformUserSummary,
} from '@alumnicommons/api-client';
import {
  useAdminRoles,
  useBulkAssignAdminRole,
  useNetworkAdminUsers,
  usePlatformUsers,
} from '@alumnicommons/api-client';
import { Button, ErrorState } from '@alumnicommons/ui';
import { useState } from 'react';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { buildNetworkUserCSV, buildPlatformUserCSV } from '../../lib/userCSV';
import {
  AdminListBottomControls,
  AdminListEmpty,
  AdminListPagination,
  AdminListSearch,
  AdminListTable,
  AdminListTableHead,
  AdminListTableRow,
  AdminListToolbar,
} from './AdminList';
import { AdminWorkspace } from './AdminWorkspace';
import {
  assignableRoles,
  roleAssignmentError,
  roleAssignmentNotice,
  selectedRole,
  type AssignableRole,
} from './userRoleBulkModel';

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

type Notice = { message: string; tone: 'success' | 'error' };

export function PlatformUsersWorkspace() {
  const [offset, setOffset] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const users = usePlatformUsers({ limit: pageSize, offset, search });
  const items = users.data?.items ?? [];
  const selectedUsers = items.filter((user) => selectedIds.includes(user.id));

  function applyBulkAction() {
    downloadCSV(buildPlatformUserCSV(selectedUsers), 'platform-users');
    setNotice({ message: exportNotice(selectedUsers.length), tone: 'success' });
    setBulkAction('');
    setSelectedIds([]);
  }

  function bulkControls(id: string) {
    return (
      <UserBulkActions
        id={id}
        action={bulkAction}
        selectedCount={selectedUsers.length}
        onActionChange={setBulkAction}
        onApply={applyBulkAction}
      />
    );
  }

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
          actions={bulkControls('platform-user-bulk-action-top')}
        />
      }
    >
      {notice && <AdminNotice notice={notice} onDismiss={() => setNotice(null)} />}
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
          editBase="/admin/platform/users"
          rows={items.map(platformRow)}
          selectedIds={selectedIds}
          onSelectedIdsChange={setSelectedIds}
        />
      )}
      {users.data && users.data.page.total > 0 && (
        <AdminListBottomControls actions={bulkControls('platform-user-bulk-action-bottom')}>
          <AdminListPagination
            embedded
            label="Users"
            limit={users.data.page.limit}
            offset={users.data.page.offset}
            total={users.data.page.total}
            onOffsetChange={(nextOffset) => {
              setOffset(nextOffset);
              setSelectedIds([]);
            }}
          />
        </AdminListBottomControls>
      )}
    </AdminWorkspace>
  );
}

export function NetworkUsersWorkspace({ scope = 'network' }: { scope?: 'network' | 'site' } = {}) {
  const [offset, setOffset] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const users = useNetworkAdminUsers({ limit: pageSize, offset, search, scope_type: scope });
  const roles = useAdminRoles({ scope_type: scope });
  const assignRole = useBulkAssignAdminRole();
  const items = users.data?.items ?? [];
  const selectedUsers = items.filter((user) => selectedIds.includes(user.id));
  const roleOptions = assignableRoles(roles.data?.items, scope);

  async function applyBulkAction() {
    if (bulkAction === 'export') {
      downloadCSV(buildNetworkUserCSV(selectedUsers), 'network-users');
      setNotice({ message: exportNotice(selectedUsers.length), tone: 'success' });
    } else if (bulkAction.startsWith('role:')) {
      const role = selectedRole(bulkAction, roleOptions);
      if (!role) return;
      if (selectedUsers.some((user) => !user.role_editable)) {
        setNotice({ message: 'Protected administrators cannot be reassigned at this level. Remove them from the selection and try again.', tone: 'error' });
        return;
      }
      if (selectedUsers.some((user) => user.status !== 'active')) {
        setNotice({ message: 'Roles can be assigned only to active memberships. Remove inactive or blocked users and try again.', tone: 'error' });
        return;
      }
      try {
        await assignRole.mutateAsync({
          scope_type: scope,
          user_ids: selectedUsers.map((user) => user.id),
          role_key: role.key,
        });
        setNotice({ message: roleAssignmentNotice(selectedUsers.length, role.name), tone: 'success' });
      } catch (error) {
        setNotice({ message: roleAssignmentError(error), tone: 'error' });
        return;
      }
    }
    setBulkAction('');
    setSelectedIds([]);
  }

  function bulkControls(id: string) {
    return (
      <UserBulkActions
        id={id}
        action={bulkAction}
        selectedCount={selectedUsers.length}
        roles={roleOptions}
        pending={assignRole.isPending}
        onActionChange={setBulkAction}
        onApply={applyBulkAction}
      />
    );
  }

  return (
    <AdminWorkspace
      title="Users"
      description={scope === 'site'
        ? 'Manage roles for members of the Network that contains this Site.'
        : 'Manage users who belong to this Network.'}
      help={scope === 'site'
        ? 'Site roles apply only on this Site. The user list is the current Network membership because Sites do not have a separate membership authority.'
        : 'This list is limited to the Network resolved from the current domain. Open a user to inspect identity and membership details.'}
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
          actions={bulkControls(`${scope}-user-bulk-action-top`)}
        />
      }
    >
      {notice && <AdminNotice notice={notice} onDismiss={() => setNotice(null)} />}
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
          editBase={scope === 'site' ? '/admin/users' : '/admin/network/users'}
          rows={items.map((user) => networkRow(user, roleOptions))}
          selectedIds={selectedIds}
          onSelectedIdsChange={setSelectedIds}
        />
      )}
      {users.data && users.data.page.total > 0 && (
        <AdminListBottomControls actions={bulkControls(`${scope}-user-bulk-action-bottom`)}>
          <AdminListPagination
            embedded
            label="Users"
            limit={users.data.page.limit}
            offset={users.data.page.offset}
            total={users.data.page.total}
            onOffsetChange={(nextOffset) => {
              setOffset(nextOffset);
              setSelectedIds([]);
            }}
          />
        </AdminListBottomControls>
      )}
    </AdminWorkspace>
  );
}

function UserTable({
  kind,
  editBase,
  rows,
  selectedIds,
  onSelectedIdsChange,
}: {
  kind: 'network' | 'platform';
  editBase: string;
  rows: UserRow[];
  selectedIds: string[];
  onSelectedIdsChange: (ids: string[]) => void;
}) {
  const pageIds = rows.map((row) => row.id);
  const selectedOnPage = pageIds.filter((id) => selectedIds.includes(id));
  const allSelected = rows.length > 0 && selectedOnPage.length === rows.length;
  const someSelected = selectedOnPage.length > 0 && !allSelected;
  return (
    <AdminListTable className="min-w-[360px] md:min-w-[780px]">
        <caption className="sr-only">
          {kind === 'platform' ? 'Platform users' : 'Users in the current Network'}
        </caption>
        <AdminListTableHead>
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
        </AdminListTableHead>
        <tbody>
          {rows.map((row) => (
            <AdminListTableRow
              key={row.id}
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
                <Link
                  href={`${editBase}/${encodeURIComponent(row.id)}`}
                  className="min-h-11 w-full min-w-0 overflow-hidden text-left font-semibold leading-5 text-[var(--teal-700)] hover:underline sm:min-h-9"
                >
                  <span className="block">{row.name}</span>
                  <span className="block truncate text-xs font-normal text-[var(--text-secondary)] md:hidden">
                    {row.username ? `ID ${row.username} · ` : ''}{row.email}
                  </span>
                </Link>
                <Link
                  href={`${editBase}/${encodeURIComponent(row.id)}`}
                  className="hidden min-h-9 text-xs text-[var(--teal-700)] hover:underline sm:absolute sm:right-2 sm:top-1/2 sm:block sm:-translate-y-1/2 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
                >
                  Edit
                </Link>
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
            </AdminListTableRow>
          ))}
        </tbody>
    </AdminListTable>
  );
}

function UserBulkActions({
  id,
  action,
  selectedCount,
  roles = [],
  pending = false,
  onActionChange,
  onApply,
}: {
  id: string;
  action: string;
  selectedCount: number;
  roles?: AssignableRole[];
  pending?: boolean;
  onActionChange: (value: string) => void;
  onApply: () => void;
}) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <label className="sr-only" htmlFor={id}>Bulk action</label>
      <select
        id={id}
        className="h-11 min-w-0 border border-[var(--border-strong)] bg-white px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)] sm:h-9 sm:w-44"
        value={action}
        onChange={(event) => onActionChange(event.target.value)}
      >
        <option value="">Bulk actions</option>
        <option value="export">Export selected</option>
        {roles.length > 0 && (
          <optgroup label="Assign role">
            {roles.map((role) => (
              <option key={role.key} value={`role:${role.key}`}>{role.name}</option>
            ))}
          </optgroup>
        )}
      </select>
      <Button
        className="h-11 rounded-none px-3 sm:h-9"
        disabled={!action || selectedCount === 0 || pending}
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

function AdminNotice({ notice, onDismiss }: { notice: Notice; onDismiss: () => void }) {
  const error = notice.tone === 'error';
  return (
    <div
      className={`mb-2 flex items-center justify-between gap-3 border border-[var(--border-strong)] border-l-4 bg-white px-3 py-2 text-sm shadow-sm ${error ? 'border-l-red-600 text-red-900' : 'border-l-emerald-600'}`}
      role={error ? 'alert' : 'status'}
    >
      <p>{notice.message}</p>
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

function networkRow(user: NetworkAdminUserSummary, roles: AssignableRole[] = []): UserRow {
  return {
    id: user.id,
    name: user.display_name,
    email: user.email,
    username: user.member_slug,
    role: roles.find((role) => role.key === user.role)?.name ?? displayRole(user.role),
    status: user.status,
    date: user.joined_at,
  };
}

function displayRole(role: string): string {
  if (role === 'platform_admin') return 'Platform Admin';
  if (role === 'network_admin') return 'Network Admin';
  if (role === 'admin') return 'Administrator';
  if (role === 'guest') return 'Guest';
  return role === 'user' ? 'User' : role;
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
