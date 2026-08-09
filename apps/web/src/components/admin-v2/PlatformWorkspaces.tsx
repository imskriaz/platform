'use client';

import { useMemo, useState } from 'react';
import { CheckCircle2, Globe2, Network, Search, ShieldCheck, X } from 'lucide-react';
import {
  usePlatformNetworks,
  usePlatformSites,
  useSetNetworkPrimarySite,
  type PlatformNetwork,
} from '@alumnicommons/api-client';
import { Button, EmptyState, ErrorState, LoadingState, cn } from '@alumnicommons/ui';

export function PlatformNetworksWorkspace() {
  const networks = usePlatformNetworks();
  const sites = usePlatformSites();
  const mutation = useSetNetworkPrimarySite();
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<{ network: PlatformNetwork; siteId: string | null }>();
  const [success, setSuccess] = useState('');

  const items = useMemo(() => (networks.data?.items ?? []).filter((network) =>
    `${network.name} ${network.slug} ${network.primary_hostname ?? ''}`.toLowerCase().includes(query.trim().toLowerCase())), [networks.data, query]);

  if (networks.isLoading || sites.isLoading) return <Workspace><LoadingState message="Loading Networks and Sites…" /></Workspace>;
  if (networks.error || sites.error || !networks.data || !sites.data) {
    return <Workspace><ErrorState title="Networks unavailable" error={networks.error ?? sites.error} onRetry={() => { networks.refetch(); sites.refetch(); }} /></Workspace>;
  }

  const submit = () => {
    if (!pending) return;
    mutation.mutate(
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

  return (
    <Workspace
      eyebrow="Platform · Tenancy"
      title="Networks"
      description="Manage the authoritative product role for every Network. The selected primary Site renders the member product; all other Sites render public websites."
    >
      {success && <Notice message={success} onClose={() => setSuccess('')} />}
      <div className="mb-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100" placeholder="Search Networks" aria-label="Search Networks" />
        </div>
        <p className="text-xs text-slate-500">{networks.data.page.total} Networks · {sites.data.page.total} Sites</p>
      </div>

      {items.length === 0 ? (
        <EmptyState title="No Networks found" description={query ? 'Clear the search to see all Networks.' : 'Networks will appear here after they are provisioned.'} />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr><th className="px-5 py-3">Network</th><th className="px-5 py-3">Sites</th><th className="px-5 py-3">Member Site</th><th className="px-5 py-3">Canonical domain</th><th className="px-5 py-3 text-right">Change role</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((network) => {
                  const candidates = sites.data.items.filter((site) => site.network_id === network.id && site.status === 'active');
                  return (
                    <tr key={network.id} className="align-middle hover:bg-slate-50/70">
                      <td className="px-5 py-4"><p className="font-semibold text-slate-900">{network.name}</p><p className="mt-1 text-xs text-slate-500">/{network.slug} · {network.status}</p></td>
                      <td className="px-5 py-4 text-slate-600">{network.site_count}</td>
                      <td className="px-5 py-4">{network.primary_site_name ? <SurfaceBadge surface="member" label={network.primary_site_name} /> : <SurfaceBadge surface="website" label="Website only" />}</td>
                      <td className="px-5 py-4 font-mono text-xs text-slate-500">{network.primary_hostname || '—'}</td>
                      <td className="px-5 py-4 text-right">
                        <label className="sr-only" htmlFor={`primary-${network.id}`}>Primary Site for {network.name}</label>
                        <select
                          id={`primary-${network.id}`}
                          value={network.primary_site_id ?? ''}
                          onChange={(event) => setPending({ network, siteId: event.target.value || null })}
                          className="h-9 max-w-[240px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                        >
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
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {pending.siteId === null
                ? `All Sites in ${pending.network.name} will render as public websites.`
                : `${sites.data.items.find((site) => site.id === pending.siteId)?.name ?? 'The selected Site'} will render the member product. Every other Site in ${pending.network.name} will render as a public website.`}
            </p>
            <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-500">This is database-driven and takes effect immediately on every mapped hostname.</p>
            {mutation.error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700" role="alert">{mutation.error.message}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPending(undefined)} disabled={mutation.isPending}>Cancel</Button>
              <Button onClick={submit} disabled={mutation.isPending}>{mutation.isPending ? 'Applying…' : 'Apply role change'}</Button>
            </div>
          </div>
        </div>
      )}
    </Workspace>
  );
}

export function PlatformSitesWorkspace() {
  const sites = usePlatformSites();
  const [query, setQuery] = useState('');
  const [surface, setSurface] = useState<'all' | 'member' | 'website'>('all');
  const items = useMemo(() => (sites.data?.items ?? []).filter((site) => {
    const matchesSurface = surface === 'all' || site.surface === surface;
    const matchesQuery = `${site.name} ${site.network_name} ${site.primary_hostname ?? ''}`.toLowerCase().includes(query.trim().toLowerCase());
    return matchesSurface && matchesQuery;
  }), [query, sites.data, surface]);

  if (sites.isLoading) return <Workspace><LoadingState message="Loading Sites…" /></Workspace>;
  if (sites.error || !sites.data) return <Workspace><ErrorState title="Sites unavailable" error={sites.error} onRetry={() => sites.refetch()} /></Workspace>;

  return (
    <Workspace eyebrow="Platform · Tenancy" title="Sites" description="Inspect each Site's resolved product surface and canonical domain. Hostnames resolve Sites but do not select behavior.">
      <div className="mb-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-sm"><Search size={15} className="absolute left-3 top-2.5 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} className="h-9 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100" placeholder="Search Sites" aria-label="Search Sites" /></div>
        <label className="sr-only" htmlFor="surface-filter">Filter by product surface</label>
        <select id="surface-filter" value={surface} onChange={(event) => setSurface(event.target.value as typeof surface)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none focus:border-teal-600">
          <option value="all">All surfaces</option><option value="member">Member product</option><option value="website">Public website</option>
        </select>
        <p className="sm:ml-auto text-xs text-slate-500">{items.length} shown</p>
      </div>
      {items.length === 0 ? <EmptyState title="No Sites found" description="Change the search or surface filter." /> : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-3">Site</th><th className="px-5 py-3">Network</th><th className="px-5 py-3">Product surface</th><th className="px-5 py-3">Canonical domain</th><th className="px-5 py-3">Status</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{items.map((site) => <tr key={site.id} className="hover:bg-slate-50/70"><td className="px-5 py-4"><p className="font-semibold text-slate-900">{site.name}</p><p className="mt-1 text-xs text-slate-500">/{site.slug}</p></td><td className="px-5 py-4 text-slate-600">{site.network_name}</td><td className="px-5 py-4"><SurfaceBadge surface={site.surface} label={site.surface === 'member' ? 'Member product' : 'Public website'} /></td><td className="px-5 py-4 font-mono text-xs text-slate-500">{site.primary_hostname || '—'}</td><td className="px-5 py-4"><span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold capitalize text-emerald-700">{site.status}</span></td></tr>)}</tbody>
        </table></div></div>
      )}
    </Workspace>
  );
}

function Workspace({ eyebrow, title, description, children }: { eyebrow?: string; title?: string; description?: string; children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-[1540px] p-4 sm:p-6 xl:p-8">{title && <header className="mb-6"><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-teal-700">{eyebrow}</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">{title}</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">{description}</p></header>}{children}</div>;
}

function SurfaceBadge({ surface, label }: { surface: 'member' | 'website'; label: string }) {
  const Icon = surface === 'member' ? Network : Globe2;
  return <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold', surface === 'member' ? 'bg-indigo-50 text-indigo-700' : 'bg-teal-50 text-teal-700')}><Icon size={12} />{label}</span>;
}

function Notice({ message, onClose }: { message: string; onClose: () => void }) {
  return <div className="mb-4 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800" role="status"><CheckCircle2 size={18} className="shrink-0" /><span className="flex-1">{message}</span><button type="button" onClick={onClose} className="rounded p-1 hover:bg-emerald-100" aria-label="Dismiss confirmation"><X size={16} /></button></div>;
}
