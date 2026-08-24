'use client';

import type { NetworkAdminUser, PlatformUser, PlatformUserMembership, UserSiteAccess } from '@alumnicommons/api-client';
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
} from '@alumnicommons/api-client';
import { Button, ErrorState } from '@alumnicommons/ui';
import { useState } from 'react';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { AdminEditor, type AdminEditorPanelSpec } from './AdminEditor';
import { AdminWorkspace } from './AdminWorkspace';
import { assignableRoles, type AssignableRole } from './userRoleBulkModel';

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
              <LabeledSelect label="Network" value={selectedNetwork} onChange={(networkId) => selectPlatformNetwork(networkId, user.memberships, setSelectedNetwork, setSelectedSite)}>
                {user.memberships.map((item) => <option key={item.network_id} value={item.network_id}>{item.network_name}</option>)}
              </LabeledSelect>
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
              <LabeledSelect label="Network" value={selectedNetwork} onChange={(networkId) => selectPlatformNetwork(networkId, user.memberships, setSelectedNetwork, setSelectedSite)}>
                {user.memberships.map((item) => <option key={item.network_id} value={item.network_id}>{item.network_name}</option>)}
              </LabeledSelect>
              {membership && (
                <>
                <div className="mt-3">
                  <LabeledSelect label="Site" value={selectedSite} onChange={setSelectedSite}>
                    {membership.sites.map((item) => <option key={item.site_id} value={item.site_id}>{item.site_name}</option>)}
                  </LabeledSelect>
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
          <Fact label="Email verified" value={user.email_verified_at ? formatDate(user.email_verified_at) : 'Not verified'} />
          <Button
            className="w-full rounded-none"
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
              <LabeledSelect
                label="Network role"
                value={user.role}
                disabled={!user.role_editable || user.status !== 'active' || assignNetworkRole.isPending}
                onChange={async (role_key) => {
                  try {
                    await assignNetworkRole.mutateAsync({ scope_type: 'network', user_ids: [user.id], role_key });
                    setNotice(successNotice('Network role updated.'));
                  } catch (error) { setNotice(errorNotice(error)); }
                }}
              >
                <RoleOptions roles={roles} current={user.role} />
              </LabeledSelect>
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
            <LabeledSelect label="Status" value={status} disabled={!user.role_editable} onChange={(value) => setStatus(value as typeof status)}>
              <StatusOptions />
            </LabeledSelect>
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
              className="w-full rounded-none"
              disabled={!user.role_editable || updateMembership.isPending}
              onClick={async () => {
                try {
                  await updateMembership.mutateAsync({ userId: user.id, input: { status } });
                  setNotice(successNotice('Network membership updated.'));
                } catch (error) { setNotice(errorNotice(error)); }
              }}
            >Update Membership</Button>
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
      action={<Link className="inline-flex min-h-9 items-center border border-[var(--border-strong)] bg-white px-3 text-sm text-[var(--teal-700)] hover:bg-slate-50" href={back}>Users</Link>}
    >
      {notice && (
        <p
          className={`mb-3 border border-[var(--border)] border-l-4 bg-white px-3 py-2 text-sm ${noticeError ? 'border-l-red-600 text-red-900' : 'border-l-emerald-600'}`}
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
      <TextField label="Display name" value={value.display_name} onChange={(display_name) => onChange({ ...value, display_name })} />
      <TextField label="Email" type="email" value={value.email} onChange={(email) => onChange({ ...value, email })} />
      <TextField label="Phone" value={value.phone ?? ''} placeholder="+880…" onChange={(phone) => onChange({ ...value, phone: phone || null })} />
      <LabeledSelect label="Account status" value={value.status} onChange={(status) => onChange({ ...value, status: status as IdentityFormValue['status'] })}><StatusOptions /></LabeledSelect>
      <TextField label="Locale" value={value.locale} onChange={(locale) => onChange({ ...value, locale })} />
      <TextField label="Timezone" value={value.timezone} onChange={(timezone) => onChange({ ...value, timezone })} />
    </div>
  );
}

function MembershipRow({ membership, roles, busy, onStatus, onRole, onRegenerate }: { membership: PlatformUserMembership; roles: AssignableRole[]; busy: boolean; onStatus: (value: string) => Promise<void>; onRole: (value: string) => Promise<void>; onRegenerate: () => Promise<void> }) {
  return (
    <section className="grid gap-3 p-3 lg:grid-cols-[minmax(12rem,1fr)_12rem_12rem_auto] lg:items-end">
      <div><h3 className="font-semibold">{membership.network_name}</h3><p className="font-mono text-xs text-[var(--text-secondary)]">{membership.member_slug}</p></div>
      <LabeledSelect label="Role" value={membership.role} disabled={!membership.role_editable || membership.status !== 'active' || busy} onChange={(value) => void onRole(value)}><RoleOptions roles={roles} current={membership.role} /></LabeledSelect>
      <LabeledSelect label="Status" value={membership.status} disabled={!membership.role_editable || busy} onChange={(value) => void onStatus(value)}><StatusOptions /></LabeledSelect>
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
  return (
    <div className="mt-3 overflow-x-auto border border-[var(--border)]">
      <table className="w-full min-w-[520px] text-left text-sm">
        <thead className="bg-slate-50 text-xs text-[var(--text-secondary)]">
          <tr><th className="px-3 py-2">Site</th><th className="px-3 py-2">Address</th><th className="px-3 py-2">Role</th></tr>
        </thead>
        <tbody>
          {sites.map((site) => (
            <tr key={site.site_id} className="border-t border-[var(--border)]">
              <td className="px-3 py-2 font-medium">{site.site_name}</td>
              <td className="px-3 py-2">
                <a href={site.site_url} className="text-[var(--teal-700)] hover:underline">{site.site_url}</a>
              </td>
              <td className="px-3 py-2">
                <select
                  aria-label={`${site.site_name} role`}
                  className="h-9 w-full border border-[var(--border-strong)] bg-white px-2"
                  value={site.role ?? networkRole}
                  disabled={!editable || busy}
                  onChange={(event) => void onRole(site.site_id, event.target.value)}
                >
                  <RoleOptions roles={roles} current={site.role ?? networkRole} />
                </select>
                {site.role === null && <span className="text-xs text-[var(--text-secondary)]">Inherited from Network</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
    <div className="flex border-b border-[var(--border)] px-3 pt-2" role="tablist">
      <Tab label="Networks" selected={value === 'networks'} onClick={() => onChange('networks')} />
      <Tab label="Sites" selected={value === 'sites'} onClick={() => onChange('sites')} />
    </div>
  );
}

function Tab({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button type="button" role="tab" aria-selected={selected} className={`min-h-10 border border-b-0 px-4 text-sm ${selected ? 'bg-white font-semibold' : 'border-transparent text-[var(--text-secondary)]'}`} onClick={onClick}>
      {label}
    </button>
  );
}

function RoleOptions({ roles, current }: { roles: AssignableRole[]; current: string }) {
  const options = roles.some((role) => role.key === current)
    ? roles
    : [{ key: current, name: displayRole(current) }, ...roles];
  return <>{options.map((role) => <option key={role.key} value={role.key}>{role.name}</option>)}</>;
}

function StatusOptions() {
  return <><option value="active">Active</option><option value="inactive">Inactive</option><option value="blocked">Blocked</option></>;
}

function LabeledSelect({ label, value, disabled, onChange, children }: { label: string; value: string; disabled?: boolean; onChange: (value: string) => void; children: React.ReactNode }) {
  return (
    <label className="block text-xs font-medium text-[var(--text-secondary)]">
      {label}
      <select className="mt-1 h-10 w-full border border-[var(--border-strong)] bg-white px-2 text-sm disabled:bg-slate-100" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </label>
  );
}

function TextField({ label, value, type = 'text', placeholder, onChange }: { label: string; value: string; type?: string; placeholder?: string; onChange: (value: string) => void }) {
  return (
    <label className="block text-xs font-medium text-[var(--text-secondary)]">
      {label}
      <input className="mt-1 h-10 w-full border border-[var(--border-strong)] px-2 text-sm" value={value} type={type} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function ConfirmRegenerateButton({ disabled, compact = false, onConfirm }: { disabled: boolean; compact?: boolean; onConfirm: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return <Button type="button" variant="outline" className={compact ? 'rounded-none' : 'w-full rounded-none'} disabled={disabled} onClick={() => setConfirming(true)}>Regenerate member ID</Button>;
  }
  return (
    <div className="flex flex-wrap gap-1">
      <Button type="button" className="rounded-none" disabled={disabled} onClick={async () => { await onConfirm(); setConfirming(false); }}>Confirm new ID</Button>
      <Button type="button" variant="outline" className="rounded-none" onClick={() => setConfirming(false)}>Cancel</Button>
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
function formatDate(value: string) { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value)); }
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
