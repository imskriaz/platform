'use client';

import { FormEvent, useMemo, useState } from 'react';
import { CheckCircle2, Globe2, Link2, Network, Pencil, Plus, Search, ShieldCheck, X } from 'lucide-react';
import {
  useCreatePlatformNetwork,
  useCreatePlatformSite,
  usePlatformNetworks,
  usePlatformSites,
  useSetNetworkPrimarySite,
  useUpdatePlatformSite,
  type PlatformNetwork,
  type PlatformSite,
} from '@alumnicommons/api-client';
import { Button, EmptyState, ErrorState, LoadingState, cn } from '@alumnicommons/ui';

const defaultNetworkForm = {
  name: '', slug: '', admin_email: '', default_locale: 'en', default_timezone: 'UTC',
};

const defaultSiteForm = {
  network_id: '', name: '', slug: '', site_address: '', admin_email: '',
  default_locale: 'en', status: 'active' as 'active' | 'suspended', make_primary: false,
};

export function PlatformNetworksWorkspace() {
  const networks = usePlatformNetworks();
  const sites = usePlatformSites();
  const primaryMutation = useSetNetworkPrimarySite();
  const createMutation = useCreatePlatformNetwork();
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<{ network: PlatformNetwork; siteId: string | null }>();
  const [success, setSuccess] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(defaultNetworkForm);

  const items = useMemo(() => (networks.data?.items ?? []).filter((network) =>
    `${network.name} ${network.slug} ${network.primary_address ?? ''}`.toLowerCase().includes(query.trim().toLowerCase())), [networks.data, query]);

  if (networks.isLoading || sites.isLoading) return <Workspace><LoadingState message="Loading Networks and Sites…" /></Workspace>;
  if (networks.error || sites.error || !networks.data || !sites.data) {
    return <Workspace><ErrorState title="Networks unavailable" error={networks.error ?? sites.error} onRetry={() => { networks.refetch(); sites.refetch(); }} /></Workspace>;
  }

  const submitPrimary = () => {
    if (!pending) return;
    primaryMutation.mutate(
      { networkId: pending.network.id, siteId: pending.siteId },
      {
        onSuccess: () => {
          setSuccess(pending.siteId === null
            ? `${pending.network.name} now uses public website surfaces only.`
            : `${pending.network.name}'s member Site was updated.`);
          setPending(undefined);
        },
      },
    );
  };

  const submitNetwork = (event: FormEvent) => {
    event.preventDefault();
    createMutation.mutate(form, {
      onSuccess: () => {
        setAdding(false);
        setForm(defaultNetworkForm);
        setSuccess(`${form.name} was created.`);
      },
    });
  };

  return (
    <Workspace
      eyebrow="Platform · Tenancy"
      title="Networks"
      description="Create Networks and choose the primary member Site for each one. Other Sites remain public websites."
      action={<Button size="sm" onClick={() => setAdding(true)}><Plus size={14} className="mr-1.5" />New Network</Button>}
    >
      {success && <Notice message={success} onClose={() => setSuccess('')} />}
      {adding && (
        <ProvisioningPanel title="Add New Network" description="Create the Network and assign its first administrator." onClose={() => setAdding(false)}>
          <form onSubmit={submitNetwork} className="space-y-5">
            <FormGrid>
              <Field label="Network Name" required><input required maxLength={160} value={form.name} onChange={(event) => setForm((value) => ({ ...value, name: event.target.value, slug: value.slug || slugify(event.target.value) }))} className={inputClass} /></Field>
              <Field label="Network Slug" hint="Lowercase words separated by hyphens." required><input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={100} value={form.slug} onChange={(event) => setForm((value) => ({ ...value, slug: event.target.value.toLowerCase() }))} className={inputClass} /></Field>
              <Field label="Network Admin Email" hint="An existing account is assigned, or a new account is created." required><input required type="email" maxLength={255} value={form.admin_email} onChange={(event) => setForm((value) => ({ ...value, admin_email: event.target.value }))} className={inputClass} /></Field>
              <Field label="Default Language"><input maxLength={20} value={form.default_locale} onChange={(event) => setForm((value) => ({ ...value, default_locale: event.target.value }))} className={inputClass} /></Field>
              <Field label="Default Timezone"><input maxLength={64} value={form.default_timezone} onChange={(event) => setForm((value) => ({ ...value, default_timezone: event.target.value }))} className={inputClass} /></Field>
            </FormGrid>
            <MutationActions pending={createMutation.isPending} error={createMutation.error?.message} submitLabel="Add Network" onCancel={() => setAdding(false)} />
          </form>
        </ProvisioningPanel>
      )}

      <ListToolbar query={query} setQuery={setQuery} placeholder="Search Networks" summary={`${networks.data.page.total} Networks · ${sites.data.page.total} Sites`} />
      {items.length === 0 ? (
        <EmptyState title="No Networks found" description={query ? 'Clear the search to see all Networks.' : 'Use New Network to create the first Network.'} />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className={tableHeadClass}><tr><th className="px-5 py-3">Network</th><th className="px-5 py-3">Sites</th><th className="px-5 py-3">Member Site</th><th className="px-5 py-3">Site Address</th><th className="px-5 py-3 text-right">Primary Site</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((network) => {
                  const candidates = sites.data.items.filter((site) => site.network_id === network.id && site.status === 'active');
                  return (
                    <tr key={network.id} className="align-middle hover:bg-slate-50/70">
                      <td className="px-5 py-4"><p className="font-semibold text-slate-900">{network.name}</p><p className="mt-1 text-xs text-slate-500">/{network.slug} · {network.status}</p></td>
                      <td className="px-5 py-4 text-slate-600">{network.site_count}</td>
                      <td className="px-5 py-4">{network.primary_site_name ? <SurfaceBadge surface="member" label={network.primary_site_name} /> : <SurfaceBadge surface="website" label="Website only" />}</td>
                      <td className="px-5 py-4 font-mono text-xs text-slate-500">{network.primary_address || '—'}</td>
                      <td className="px-5 py-4 text-right">
                        <label className="sr-only" htmlFor={`primary-${network.id}`}>Primary Site for {network.name}</label>
                        <select id={`primary-${network.id}`} value={network.primary_site_id ?? ''} onChange={(event) => setPending({ network, siteId: event.target.value || null })} className={`${inputClass} max-w-[240px] text-xs`}>
                          <option value="">No member Site</option>
                          {candidates.map((site) => <option key={site.id} value={site.id}>{site.name}</option>)}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {pending && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/55 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="primary-site-title">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-amber-50 text-amber-700"><ShieldCheck size={21} /></span>
            <h2 id="primary-site-title" className="mt-4 text-lg font-bold text-slate-950">Confirm product role change</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">{pending.siteId === null ? `All Sites in ${pending.network.name} will render as public websites.` : `${sites.data.items.find((site) => site.id === pending.siteId)?.name ?? 'The selected Site'} will render the member product. Every other Site in ${pending.network.name} will render as a public website.`}</p>
            {primaryMutation.error && <p className={errorClass} role="alert">{primaryMutation.error.message}</p>}
            <div className="mt-6 flex justify-end gap-2"><Button variant="outline" onClick={() => setPending(undefined)} disabled={primaryMutation.isPending}>Cancel</Button><Button onClick={submitPrimary} disabled={primaryMutation.isPending}>{primaryMutation.isPending ? 'Applying…' : 'Apply role change'}</Button></div>
          </div>
        </div>
      )}
    </Workspace>
  );
}

export function PlatformSitesWorkspace() {
  const sites = usePlatformSites();
  const networks = usePlatformNetworks();
  const createMutation = useCreatePlatformSite();
  const updateMutation = useUpdatePlatformSite();
  const [query, setQuery] = useState('');
  const [surface, setSurface] = useState<'all' | 'member' | 'website'>('all');
  const [editing, setEditing] = useState<PlatformSite | 'new'>();
  const [form, setForm] = useState(defaultSiteForm);
  const [success, setSuccess] = useState('');
  const items = useMemo(() => (sites.data?.items ?? []).filter((site) => {
    const matchesSurface = surface === 'all' || site.surface === surface;
    const matchesQuery = `${site.name} ${site.network_name} ${site.site_address ?? ''}`.toLowerCase().includes(query.trim().toLowerCase());
    return matchesSurface && matchesQuery;
  }), [query, sites.data, surface]);

  if (sites.isLoading || networks.isLoading) return <Workspace><LoadingState message="Loading Sites…" /></Workspace>;
  if (sites.error || networks.error || !sites.data || !networks.data) return <Workspace><ErrorState title="Sites unavailable" error={sites.error ?? networks.error} onRetry={() => { sites.refetch(); networks.refetch(); }} /></Workspace>;

  const openNew = () => {
    setEditing('new');
    setForm({ ...defaultSiteForm, network_id: networks.data.items[0]?.id ?? '' });
  };
  const openEdit = (site: PlatformSite) => {
    setEditing(site);
    setForm({ network_id: site.network_id, name: site.name, slug: site.slug, site_address: site.site_address ?? '', admin_email: '', default_locale: site.default_locale, status: site.status === 'suspended' ? 'suspended' : 'active', make_primary: site.surface === 'member' });
  };
  const submitSite = (event: FormEvent) => {
    event.preventDefault();
    if (editing === 'new') {
      createMutation.mutate({ network_id: form.network_id, name: form.name, slug: form.slug, site_address: form.site_address, admin_email: form.admin_email, default_locale: form.default_locale, make_primary: form.make_primary }, {
        onSuccess: () => { setEditing(undefined); setSuccess(`${form.name} was added.`); },
      });
      return;
    }
    if (editing) {
      updateMutation.mutate({ siteId: editing.id, input: { network_id: form.network_id, name: form.name, slug: form.slug, site_address: form.site_address, status: form.status, default_locale: form.default_locale } }, {
        onSuccess: () => { setEditing(undefined); setSuccess(`${form.name} was updated.`); },
      });
    }
  };
  const activeMutation = editing === 'new' ? createMutation : updateMutation;

  return (
    <Workspace eyebrow="Platform · Tenancy" title="Sites" description="Add and edit Sites using the same domain-and-path addressing model as WordPress Multisite." action={<Button size="sm" onClick={openNew}><Plus size={14} className="mr-1.5" />Add New Site</Button>}>
      {success && <Notice message={success} onClose={() => setSuccess('')} />}
      {editing && (
        <ProvisioningPanel title={editing === 'new' ? 'Add New Site' : `Edit Site: ${editing.name}`} description={editing === 'new' ? 'Create the Site, route its address, and assign its first administrator.' : 'Update the Site details and address. The routing change takes effect immediately.'} onClose={() => setEditing(undefined)}>
          <form onSubmit={submitSite} className="space-y-5">
            <FormGrid>
              <Field label="Network" hint={editing === 'new' ? undefined : 'Move this Site by selecting a different Network.'} required><select required value={form.network_id} onChange={(event) => setForm((value) => ({ ...value, network_id: event.target.value }))} className={inputClass}><option value="">Select Network</option>{networks.data.items.map((network) => <option key={network.id} value={network.id}>{network.name}</option>)}</select></Field>
              <Field label="Site Title" required><input required maxLength={160} value={form.name} onChange={(event) => setForm((value) => ({ ...value, name: event.target.value, slug: value.slug || slugify(event.target.value) }))} className={inputClass} /></Field>
              <Field label="Site Slug" hint="Internal identifier; the Site Address controls routing." required><input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={100} value={form.slug} onChange={(event) => setForm((value) => ({ ...value, slug: event.target.value.toLowerCase() }))} className={inputClass} /></Field>
              <Field label="Site Address" hint="Free text: alumni.example.org, example.org, or example.org/schools/alumni" required wide><div className="relative"><Link2 size={15} className="absolute left-3 top-3 text-slate-400" /><input required maxLength={2300} placeholder="example.org/alumni" value={form.site_address} onChange={(event) => setForm((value) => ({ ...value, site_address: event.target.value }))} className={`${inputClass} pl-9 font-mono`} /></div></Field>
              {editing === 'new' && <Field label="Admin Email" hint="An existing account is assigned, or a new account is created." required><input required type="email" maxLength={255} value={form.admin_email} onChange={(event) => setForm((value) => ({ ...value, admin_email: event.target.value }))} className={inputClass} /></Field>}
              <Field label="Default Language"><input maxLength={20} value={form.default_locale} onChange={(event) => setForm((value) => ({ ...value, default_locale: event.target.value }))} className={inputClass} /></Field>
              {editing !== 'new' && <Field label="Status"><select value={form.status} onChange={(event) => setForm((value) => ({ ...value, status: event.target.value as 'active' | 'suspended' }))} className={inputClass}><option value="active">Active</option><option value="suspended">Suspended</option></select></Field>}
            </FormGrid>
            {editing === 'new' && <label className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm"><input type="checkbox" checked={form.make_primary} onChange={(event) => setForm((value) => ({ ...value, make_primary: event.target.checked }))} className="mt-0.5 h-4 w-4 accent-teal-700" /><span><strong className="block text-slate-800">Use as the Network&apos;s member Site</strong><span className="mt-1 block text-xs leading-5 text-slate-500">If the Network has no primary Site, this Site becomes primary automatically.</span></span></label>}
            <MutationActions pending={activeMutation.isPending} error={activeMutation.error?.message} submitLabel={editing === 'new' ? 'Add Site' : 'Save Changes'} onCancel={() => setEditing(undefined)} />
          </form>
        </ProvisioningPanel>
      )}

      <div className="mb-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <SearchBox query={query} setQuery={setQuery} placeholder="Search Sites" />
        <label className="sr-only" htmlFor="surface-filter">Filter by product surface</label>
        <select id="surface-filter" value={surface} onChange={(event) => setSurface(event.target.value as typeof surface)} className={`${inputClass} w-auto`}><option value="all">All surfaces</option><option value="member">Member product</option><option value="website">Public website</option></select>
        <p className="text-xs text-slate-500 sm:ml-auto">{items.length} shown</p>
      </div>
      {items.length === 0 ? <EmptyState title="No Sites found" description={query ? 'Change the search or surface filter.' : 'Use Add New Site to create the first Site.'} /> : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[860px] text-left text-sm">
          <thead className={tableHeadClass}><tr><th className="px-5 py-3">Site</th><th className="px-5 py-3">Network</th><th className="px-5 py-3">Product Surface</th><th className="px-5 py-3">Site Address</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Actions</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{items.map((site) => <tr key={site.id} className="group hover:bg-slate-50/70"><td className="px-5 py-4"><p className="font-semibold text-slate-900">{site.name}</p><p className="mt-1 text-xs text-slate-500">/{site.slug}</p></td><td className="px-5 py-4 text-slate-600">{site.network_name}</td><td className="px-5 py-4"><SurfaceBadge surface={site.surface} label={site.surface === 'member' ? 'Member product' : 'Public website'} /></td><td className="px-5 py-4 font-mono text-xs text-slate-500">{site.site_address || '—'}</td><td className="px-5 py-4"><StatusBadge status={site.status} /></td><td className="px-5 py-4 text-right"><button type="button" onClick={() => openEdit(site)} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50"><Pencil size={13} />Edit</button></td></tr>)}</tbody>
        </table></div></div>
      )}
    </Workspace>
  );
}

function Workspace({ eyebrow, title, description, action, children }: { eyebrow?: string; title?: string; description?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-[1540px] p-4 sm:p-6 xl:p-8">{title && <header className="mb-6"><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-teal-700">{eyebrow}</p><div className="mt-2 flex flex-wrap items-center gap-3"><h1 className="text-3xl font-bold tracking-tight text-slate-950">{title}</h1>{action}</div><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">{description}</p></header>}{children}</div>;
}

function ProvisioningPanel({ title, description, onClose, children }: { title: string; description: string; onClose: () => void; children: React.ReactNode }) {
  return <section className="mb-5 overflow-hidden rounded-xl border border-teal-200 bg-white shadow-sm" aria-labelledby="provisioning-title"><div className="flex items-start justify-between border-b border-teal-100 bg-teal-50/70 px-5 py-4"><div><h2 id="provisioning-title" className="text-base font-bold text-slate-950">{title}</h2><p className="mt-1 text-xs leading-5 text-slate-600">{description}</p></div><button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-white" aria-label="Close form"><X size={17} /></button></div><div className="p-5">{children}</div></section>;
}

function FormGrid({ children }: { children: React.ReactNode }) { return <div className="grid gap-4 md:grid-cols-2">{children}</div>; }
function Field({ label, hint, required, wide, children }: { label: string; hint?: string; required?: boolean; wide?: boolean; children: React.ReactNode }) { return <label className={cn('block', wide && 'md:col-span-2')}><span className="text-xs font-semibold text-slate-800">{label}{required && <span className="ml-1 text-rose-600">*</span>}</span>{hint && <span className="mt-1 block text-[11px] leading-4 text-slate-500">{hint}</span>}<span className="mt-1.5 block">{children}</span></label>; }
function MutationActions({ pending, error, submitLabel, onCancel }: { pending: boolean; error?: string; submitLabel: string; onCancel: () => void }) { return <div><div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><Button type="button" variant="outline" onClick={onCancel} disabled={pending}>Cancel</Button><Button type="submit" disabled={pending}>{pending ? 'Saving…' : submitLabel}</Button></div>{error && <p className={errorClass} role="alert">{error}</p>}</div>; }

function ListToolbar({ query, setQuery, placeholder, summary }: { query: string; setQuery: (value: string) => void; placeholder: string; summary: string }) { return <div className="mb-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"><SearchBox query={query} setQuery={setQuery} placeholder={placeholder} /><p className="text-xs text-slate-500">{summary}</p></div>; }
function SearchBox({ query, setQuery, placeholder }: { query: string; setQuery: (value: string) => void; placeholder: string }) { return <div className="relative w-full sm:max-w-sm"><Search size={15} className="absolute left-3 top-2.5 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} className={`${inputClass} pl-9`} placeholder={placeholder} aria-label={placeholder} /></div>; }

function SurfaceBadge({ surface, label }: { surface: 'member' | 'website'; label: string }) { const Icon = surface === 'member' ? Network : Globe2; return <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold', surface === 'member' ? 'bg-indigo-50 text-indigo-700' : 'bg-teal-50 text-teal-700')}><Icon size={12} />{label}</span>; }
function StatusBadge({ status }: { status: string }) { const active = status === 'active'; return <span className={cn('rounded-full px-2 py-1 text-[10px] font-semibold capitalize', active ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700')}>{status}</span>; }
function Notice({ message, onClose }: { message: string; onClose: () => void }) { return <div className="mb-4 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800" role="status"><CheckCircle2 size={18} className="shrink-0" /><span className="flex-1">{message}</span><button type="button" onClick={onClose} className="rounded p-1 hover:bg-emerald-100" aria-label="Dismiss confirmation"><X size={16} /></button></div>; }

function slugify(value: string) { return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

const inputClass = 'h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-100 disabled:text-slate-500';
const tableHeadClass = 'border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500';
const errorClass = 'mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700';
