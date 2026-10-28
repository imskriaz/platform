'use client';

import type { NetworkAdminUser, PlatformUser, PlatformUserMembership, UserSiteAccess } from '@platform/api-client';
import {
  useAdminRoles,
  useAssignUserSiteRole,
  useAssignPlatformUserNetworkRole,
  useAssignPlatformUserSiteRole,
  useBulkAssignAdminRole,
  useNetworkAdminUser,
  usePlatformUser,
  usePlatformUserRoleOptions,
  useRegenerateNetworkUserMemberSlug,
  useRegeneratePlatformUserMemberSlug,
  useUpdateNetworkUserMembership,
  useUpdatePlatformUser,
  useUpdatePlatformUserMembership,
} from '@platform/api-client';
import { AdminFormControl, Button, ErrorState, type FormOption } from '@platform/ui';
import { useState } from 'react';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { formatMediumDate } from '@platform/ui/date-format';
import { text } from '@/lib/text';
import { AdminEditor, type AdminEditorPanelSpec } from './AdminEditor';
import {
  type AdminListColumn,
  AdminListTable,
} from './AdminList';
import { AdminWorkspace } from './AdminWorkspace';
import { assignableRoles, type AssignableRole } from './userRoleBulkModel';
import { userEditorFields } from './settingsFieldDefinitions';

type Area = 'platform' | 'network' | 'site';
type Notice = { message: string; tone: 'success' | 'error' };

export function UserEditorWorkspace({ area, userId }: { area: Area; userId: string }) {
  return area === 'platform'
    ? <PlatformUserEditor userId={userId} />
    : <NetworkUserEditor userId={userId} area={area} />;
}

function PlatformUserEditor({ userId }: { userId: string }) {
  const user = usePlatformUser(userId);
  if (user.isLoading) return <EditorLoading />;
  if (user.error || !user.data) return <EditorError onRetry={() => user.refetch()} />;
  return <PlatformUserEditorReady user={user.data} />;
}

function PlatformUserEditorReady({ user }: { user: PlatformUser }) {
  const updateIdentity = useUpdatePlatformUser();
  const updateMembership = useUpdatePlatformUserMembership();
  const regenerateSlug = useRegeneratePlatformUserMemberSlug();
  const assignNetworkRole = useAssignPlatformUserNetworkRole();
  const assignSiteRole = useAssignPlatformUserSiteRole();
  const [identity, setIdentity] = useState(() => ({
    display_name: user.display_name,
    email: user.email,
    phone: user.phone,
    status: user.status,
    locale: user.locale,
    timezone: user.timezone,
  }));
  const [notice, setNotice] = useState<Notice | null>(null);
  const [tab, setTab] = useState<'networks' | 'sites'>('networks');
  const [selectedNetwork, setSelectedNetwork] = useState(user.memberships[0]?.network_id ?? '');
  const membership = user.memberships.find((item) => item.network_id === selectedNetwork);
  const [selectedSite, setSelectedSite] = useState(membership?.sites[0]?.site_id ?? '');
  const networkRoleQuery = usePlatformUserRoleOptions(
    { scope_type: 'network', network_id: selectedNetwork },
    { enabled: tab === 'networks' && selectedNetwork !== '' },
  );
  const siteRoleQuery = usePlatformUserRoleOptions(
    { scope_type: 'site', network_id: selectedNetwork, site_id: selectedSite },
    { enabled: tab === 'sites' && selectedNetwork !== '' && selectedSite !== '' },
  );
  const networkRoles = assignableRoles(networkRoleQuery.data?.items, 'network');
  const siteRoles = assignableRoles(siteRoleQuery.data?.items, 'site');
  const site = membership?.sites.find((item) => item.site_id === selectedSite);

  const panels: AdminEditorPanelSpec[] = [
    {
      id: 'identity', title: 'Global identity', region: 'content', immovable: true,
      description: 'Identity is global and can be changed only by a Platform administrator.',
      content: <IdentityForm value={identity} onChange={setIdentity} />,
    },
    {
      id: 'access', title: 'Memberships and Site access', region: 'content',
      content: (
        <div>
          <TabBar value={tab} onChange={setTab} />
          {user.memberships.length === 0 ? (
            <p className="p-3 text-sm text-[var(--text-secondary)]">This user has no Network memberships.</p>
          ) : tab === 'networks' ? (
            <div className="space-y-3 p-3">
              <AdminFormControl field={userEditorFields.network} options={user.memberships.map((item) => ({ label: item.network_name, value: item.network_id }))} value={selectedNetwork} onChange={(networkId) => selectPlatformNetwork(text(networkId), user.memberships, setSelectedNetwork, setSelectedSite)} />
              {networkRoleQuery.isLoading ? (
                <p className="text-sm text-[var(--text-secondary)]" role="status">Loading Network roles…</p>
              ) : networkRoleQuery.error ? (
                <ErrorState title="Network roles unavailable" onRetry={() => networkRoleQuery.refetch()} />
              ) : membership && (
                <MembershipRow
                  membership={membership}
                  roles={networkRoles}
                  busy={updateMembership.isPending || assignNetworkRole.isPending || regenerateSlug.isPending}
                  onStatus={async (status) => {
                    try {
                      await updateMembership.mutateAsync({ userId: user.id, networkId: membership.network_id, input: { status: status as 'active' | 'inactive' | 'blocked' } });
                      setNotice(successNotice(`${membership.network_name} membership updated.`));
                    } catch (error) { setNotice(errorNotice(error)); }
                  }}
                  onRole={async (role_key) => {
                    try {
                      await assignNetworkRole.mutateAsync({ userId: user.id, networkId: membership.network_id, input: { role_key } });
                      setNotice(successNotice(`${membership.network_name} role updated.`));
                    } catch (error) { setNotice(errorNotice(error)); }
                  }}
                  onRegenerate={async () => {
                    try {
                      await regenerateSlug.mutateAsync({ userId: user.id, networkId: membership.network_id, input: { expected_member_slug: membership.member_slug } });
                      setNotice(successNotice(`${membership.network_name} member ID regenerated.`));
                    } catch (error) { setNotice(errorNotice(error)); }
                  }}
                />
              )}
            </div>
          ) : (
            <div className="p-3">
              <AdminFormControl field={userEditorFields.network} options={user.memberships.map((item) => ({ label: item.network_name, value: item.network_id }))} value={selectedNetwork} onChange={(networkId) => selectPlatformNetwork(text(networkId), user.memberships, setSelectedNetwork, setSelectedSite)} />
              {membership && (
                <>
                <div className="mt-3">
                  <AdminFormControl field={userEditorFields.site} options={membership.sites.map((item) => ({ label: item.site_name, value: item.site_id }))} value={selectedSite} onChange={(siteId) => setSelectedSite(text(siteId))} />
                </div>
                {siteRoleQuery.isLoading ? (
                  <p className="mt-3 text-sm text-[var(--text-secondary)]" role="status">Loading Site roles…</p>
                ) : siteRoleQuery.error ? (
                  <div className="mt-3"><ErrorState title="Site roles unavailable" onRetry={() => siteRoleQuery.refetch()} /></div>
                ) : (
                  <SiteAccessTable
                    sites={site ? [site] : []}
                    networkRole={membership.role}
                    roles={siteRoles}
                    editable={membership.role_editable && membership.status === 'active'}
                    busy={assignSiteRole.isPending}
                    onRole={async (siteId, role_key) => {
                      try {
                        await assignSiteRole.mutateAsync({ userId: user.id, networkId: membership.network_id, siteId, input: { role_key } });
                        setNotice(successNotice('Site role updated.'));
                      } catch (error) { setNotice(errorNotice(error)); }
                    }}
                  />
                )}
                </>
              )}
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'save', title: 'User', region: 'sidebar', immovable: true,
      content: (
        <div className="space-y-3 p-3">
          <Fact label="Authority" value={user.platform_admin ? 'Platform Admin' : 'User'} />
          <Fact label="Email verified" value={user.email_verified_at ? formatMediumDate(user.email_verified_at) : 'Not verified'} />
          <Button
            className="w-full"
            disabled={updateIdentity.isPending}
            onClick={async () => {
              try {
                await updateIdentity.mutateAsync({ userId: user.id, input: identity });
                setNotice(successNotice('Global identity updated.'));
              } catch (error) { setNotice(errorNotice(error)); }
            }}
          >Update User</Button>
        </div>
      ),
    },
  ];
  return <EditorShell title={`Edit User ${user.display_name}`} back="/admin/platform/users" notice={notice} panels={panels} />;
}

function NetworkUserEditor({ userId, area }: { userId: string; area: 'network' | 'site' }) {
  const scope = area === 'site' ? 'site' : 'network';
  const user = useNetworkAdminUser(userId, { scope_type: scope });
  const roles = useAdminRoles({ scope_type: scope });
  const roleOptions = assignableRoles(roles.data?.items, scope);
  if (user.isLoading || roles.isLoading) return <EditorLoading />;
  if (user.error || roles.error || !user.data) {
    return <EditorError onRetry={() => { void user.refetch(); void roles.refetch(); }} />;
  }
  return <NetworkUserEditorReady user={user.data} area={area} roles={roleOptions} />;
}

function NetworkUserEditorReady({ user, area, roles }: { user: NetworkAdminUser; area: 'network' | 'site'; roles: AssignableRole[] }) {
  const updateMembership = useUpdateNetworkUserMembership();
  const regenerateSlug = useRegenerateNetworkUserMemberSlug();
  const assignNetworkRole = useBulkAssignAdminRole();
  const assignSiteRole = useAssignUserSiteRole(area);
  const [status, setStatus] = useState(user.status);
  const [notice, setNotice] = useState<Notice | null>(null);
  const visibleSites = area === 'site' ? user.sites.slice(0, 1) : user.sites;
  const panels: AdminEditorPanelSpec[] = [
    {
      id: 'identity', title: 'Identity', region: 'content', immovable: true,
      description: 'Global identity is read-only here. Platform administration owns these fields.',
      content: <ReadOnlyIdentity user={user} />,
    },
    {
      id: 'membership', title: area === 'site' ? 'Current Site access' : 'Current Network membership', region: 'content',
      content: (
        <div className="space-y-4 p-3">
          {area === 'network' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Fact label="Member ID" value={user.member_slug} mono />
              <AdminFormControl
                field={userEditorFields.role}
                options={roleOptions(roles, user.role)}
                value={user.role}
                disabled={!user.role_editable || user.status !== 'active' || assignNetworkRole.isPending}
                onChange={async (roleValue) => {
                  const role_key = text(roleValue);
                  try {
                    await assignNetworkRole.mutateAsync({ scope_type: 'network', user_ids: [user.id], role_key });
                    setNotice(successNotice('Network role updated.'));
                  } catch (error) { setNotice(errorNotice(error)); }
                }}
              />
            </div>
          )}
          <SiteAccessTable
            sites={visibleSites}
            networkRole={user.role}
            roles={roles}
            editable={user.role_editable && user.status === 'active'}
            busy={assignSiteRole.isPending}
            onRole={async (siteId, role_key) => {
              try {
                await assignSiteRole.mutateAsync({ userId: user.id, siteId, input: { role_key } });
                setNotice(successNotice('Site role updated.'));
              } catch (error) { setNotice(errorNotice(error)); }
            }}
          />
        </div>
      ),
    },
    {
      id: 'membership-status', title: area === 'site' ? 'Access' : 'Membership', region: 'sidebar', immovable: true,
      content: (
        <div className="space-y-3 p-3">
          {area === 'network' ? <>
            <AdminFormControl field={userEditorFields.membership_status} options={statusOptions} value={status} disabled={!user.role_editable} onChange={(value) => setStatus(text(value) as typeof status)} />
            <ConfirmRegenerateButton
              disabled={!user.role_editable || regenerateSlug.isPending}
              onConfirm={async () => {
                try {
                  await regenerateSlug.mutateAsync({ userId: user.id, input: { expected_member_slug: user.member_slug } });
                  setNotice(successNotice('Opaque member ID regenerated.'));
                } catch (error) { setNotice(errorNotice(error)); }
              }}
            />
            <Button
              className="w-full"
              disabled={!user.role_editable || updateMembership.isPending}
              onClick={async () => {
                try {
                  await updateMembership.mutateAsync({ userId: user.id, input: { status } });
                  setNotice(successNotice('Network membership updated.'));
                } catch (error) { setNotice(errorNotice(error)); }
              }}
            >Edit User</Button>
          </> : <Fact label="Scope" value="Current Site only" />}
        </div>
      ),
    },
  ];
  const back = area === 'site' ? '/admin/users' : '/admin/network/users';
  return <EditorShell title={`Edit User ${user.display_name}`} back={back} notice={notice} panels={panels} />;
}

function EditorShell({ title, back, notice, panels }: { title: string; back: string; notice: Notice | null; panels: AdminEditorPanelSpec[] }) {
  const noticeError = notice?.tone === 'error';
  return (
    <AdminWorkspace
      title={title}
      description="Review and update this user at the current administration level."
      help="Panels can be reordered and moved between columns. Higher authority remains hidden outside its owning level."
      action={<Link className="inline-flex min-h-9 items-center border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--link)] hover:bg-[var(--surface-2)]" href={back}>Users</Link>}
    >
      {notice && (
        <p
          className={`mb-3 border border-[var(--border)] border-l-4 bg-[var(--surface)] px-3 py-2 text-sm ${noticeError ? 'border-l-[var(--danger)] text-[var(--danger)]' : 'border-l-[var(--success)]'}`}
          role={noticeError ? 'alert' : 'status'}
        >
          {notice.message}
        </p>
      )}
      <AdminEditor ariaLabel={title} panels={panels} />
    </AdminWorkspace>
  );
}

type IdentityFormValue = { display_name: string; email: string; phone: string | null; status: 'active' | 'inactive' | 'blocked'; locale: string; timezone: string };
function IdentityForm({ value, onChange }: { value: IdentityFormValue; onChange: (next: IdentityFormValue) => void }) {
  return (
    <div className="grid gap-4 p-3 sm:grid-cols-2">
      <AdminFormControl field={userEditorFields.display_name} value={value.display_name} onChange={(display_name) => onChange({ ...value, display_name: text(display_name) })} />
      <AdminFormControl field={userEditorFields.email} value={value.email} onChange={(email) => onChange({ ...value, email: text(email) })} />
      <AdminFormControl field={userEditorFields.phone} value={value.phone ?? ''} onChange={(phone) => onChange({ ...value, phone: text(phone) || null })} />
      <AdminFormControl field={userEditorFields.status} options={statusOptions} value={value.status} onChange={(status) => onChange({ ...value, status: text(status) as IdentityFormValue['status'] })} />
      <AdminFormControl field={userEditorFields.locale} value={value.locale} onChange={(locale) => onChange({ ...value, locale: text(locale) })} />
      <AdminFormControl field={userEditorFields.timezone} value={value.timezone} onChange={(timezone) => onChange({ ...value, timezone: text(timezone) })} />
    </div>
  );
}

function MembershipRow({ membership, roles, busy, onStatus, onRole, onRegenerate }: { membership: PlatformUserMembership; roles: AssignableRole[]; busy: boolean; onStatus: (value: string) => Promise<void>; onRole: (value: string) => Promise<void>; onRegenerate: () => Promise<void> }) {
  return (
    <section className="grid gap-3 p-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] xl:items-end">
      <div><h3 className="font-semibold">{membership.network_name}</h3><p className="font-mono text-xs text-[var(--text-secondary)]">{membership.member_slug}</p></div>
      <div className="min-w-0"><AdminFormControl field={userEditorFields.role} options={roleOptions(roles, membership.role)} value={membership.role} disabled={!membership.role_editable || membership.status !== 'active' || busy} onChange={(value) => void onRole(text(value))} /></div>
      <div className="min-w-0"><AdminFormControl field={userEditorFields.membership_status} options={statusOptions} value={membership.status} disabled={!membership.role_editable || busy} onChange={(value) => void onStatus(text(value))} /></div>
      <ConfirmRegenerateButton disabled={!membership.role_editable || busy} compact onConfirm={onRegenerate} />
    </section>
  );
}

function SiteAccessTable({
  sites, networkRole, roles, editable, busy, onRole,
}: {
  sites: UserSiteAccess[];
  networkRole: string;
  roles: AssignableRole[];
  editable: boolean;
  busy: boolean;
  onRole: (siteId: string, role: string) => Promise<void>;
}) {
  if (sites.length === 0) {
    return <p className="py-3 text-sm text-[var(--text-secondary)]">No Sites are available in this Network.</p>;
  }
  const roleField = {
    ...userEditorFields.role,
    general: { ...userEditorFields.role.general, label_visibility: 'hidden' as const },
  };
  const columns: Array<AdminListColumn<UserSiteAccess>> = [
    {
      key: 'site',
      header: 'Site',
      primary: true,
      headerClassName: 'w-1/2 px-2 py-1.5',
      className: 'px-2 py-1.5',
      render: (site) => (
        <div className="min-w-0">
          <span className="block font-semibold text-[var(--text-primary)]">{site.site_name}</span>
          <a
            href={site.site_url}
            className="mt-0.5 block break-all text-xs leading-4 text-[var(--link)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal-600)]"
          >
            {site.site_url}
          </a>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      headerClassName: 'w-1/2 px-2 py-1.5',
      className: 'px-2 py-1.5',
      render: (site) => (
        <div className="grid min-w-0 gap-1 sm:grid-cols-[minmax(10rem,22rem)_auto] sm:items-center sm:gap-2">
          <div className="min-w-0"><AdminFormControl
            field={roleField}
            options={roleOptions(roles, site.role ?? networkRole)}
            value={site.role ?? networkRole}
            disabled={!editable || busy}
            onChange={(value) => void onRole(site.site_id, text(value))}
          /></div>
          {site.role === null && (
            <span className="w-fit whitespace-nowrap border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 text-[11px] font-medium leading-4 text-[var(--text-secondary)]">
              From Network
            </span>
          )}
        </div>
      ),
    },
  ];
  return (
    <AdminListTable variant="grid" listId="user-site-role-assignments" caption="Site role assignments" items={sites} getRowKey={(site) => site.site_id} columns={columns} className="table-fixed" />
  );
}

function ReadOnlyIdentity({ user }: { user: NetworkAdminUser }) {
  return (
    <dl className="grid gap-4 p-3 sm:grid-cols-2">
      <Fact label="Display name" value={user.display_name} />
      <Fact label="Email" value={user.email} />
      <Fact label="Phone" value={user.phone ?? 'Not provided'} />
      <Fact label="Global account" value={capitalize(user.global_status)} />
      <Fact label="Locale" value={user.locale} />
      <Fact label="Timezone" value={user.timezone} />
    </dl>
  );
}

function TabBar({ value, onChange }: { value: 'networks' | 'sites'; onChange: (value: 'networks' | 'sites') => void }) {
  return (
    <div role="group" aria-label="User access scope" className="flex gap-1 border-b border-[var(--border)] px-3 py-2">
      <Button type="button" variant={value === 'networks' ? 'secondary' : 'ghost'} aria-pressed={value === 'networks'} onClick={() => onChange('networks')}>Networks</Button>
      <Button type="button" variant={value === 'sites' ? 'secondary' : 'ghost'} aria-pressed={value === 'sites'} onClick={() => onChange('sites')}>Sites</Button>
    </div>
  );
}

function roleOptions(roles: AssignableRole[], current: string): FormOption[] {
  const options = roles.some((role) => role.key === current)
    ? roles
    : [{ key: current, name: displayRole(current) }, ...roles];
  return options.map((role) => ({ label: role.name, value: role.key }));
}

const statusOptions: FormOption[] = [
  { label: 'Active', value: 'active' },
  { label: 'Inactive', value: 'inactive' },
  { label: 'Blocked', value: 'blocked' },
];

function ConfirmRegenerateButton({ disabled, compact = false, onConfirm }: { disabled: boolean; compact?: boolean; onConfirm: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return <Button type="button" variant="outline" className={compact ? undefined : 'w-full'} disabled={disabled} onClick={() => setConfirming(true)}>Regenerate member ID</Button>;
  }
  return (
    <div className="flex flex-wrap gap-1">
      <Button type="button" disabled={disabled} onClick={async () => { await onConfirm(); setConfirming(false); }}>Confirm new ID</Button>
      <Button type="button" variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
      <p className="w-full text-xs text-[var(--text-secondary)]">Links using the current ID will stop working.</p>
    </div>
  );
}

function Fact({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return <div><dt className="text-xs font-medium text-[var(--text-secondary)]">{label}</dt><dd className={`mt-0.5 break-words text-sm ${mono ? 'font-mono' : ''}`}>{value}</dd></div>;
}

function EditorLoading() {
  return <main className="p-5 text-sm text-[var(--text-secondary)]" role="status">Loading user…</main>;
}

function EditorError({ onRetry }: { onRetry: () => void }) {
  return <main className="p-5"><ErrorState title="User unavailable" onRetry={onRetry} /></main>;
}
function displayRole(role: string) {
  if (role === 'platform_admin') return 'Platform Admin';
  if (role === 'network_admin') return 'Network Admin';
  if (role === 'admin') return 'Administrator';
  if (role === 'user') return 'User';
  if (role === 'guest') return 'Guest';
  return role.replace(/^custom\./, '').replaceAll('-', ' ');
}
function capitalize(value: string) { return value ? `${value[0].toUpperCase()}${value.slice(1)}` : value; }
function successNotice(message: string): Notice { return { message, tone: 'success' }; }
function errorNotice(error: unknown): Notice {
  void error;
  return { message: 'The update could not be completed. Review the current values and try again.', tone: 'error' };
}
function selectPlatformNetwork(
  networkId: string,
  memberships: PlatformUserMembership[],
  setNetwork: (value: string) => void,
  setSite: (value: string) => void,
) {
  setNetwork(networkId);
  setSite(memberships.find((item) => item.network_id === networkId)?.sites[0]?.site_id ?? '');
}
