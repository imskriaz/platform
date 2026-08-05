'use client';

import * as React from 'react';
import { Check, ChevronsUpDown, Sparkles, Building2 } from 'lucide-react';

export interface TenantOption {
  hostname: string;
  label: string;
  networkId: string;
  badge: string;
  color: string;
}

export const TENANTS: TenantOption[] = [
  {
    hostname: 'localhost',
    label: 'Root Foundation',
    networkId: '1',
    badge: 'Network 1',
    color: 'bg-indigo-600 text-white',
  },
  {
    hostname: 'alpha.localhost',
    label: 'Alpha AI Innovations',
    networkId: '2',
    badge: 'Network 2',
    color: 'bg-emerald-600 text-white',
  },
  {
    hostname: 'beta.localhost',
    label: 'Beta Systems Enterprise',
    networkId: '3',
    badge: 'Network 3',
    color: 'bg-blue-600 text-white',
  },
];

export function TenantSwitcher({ isDark = false }: { isDark?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [currentHost, setCurrentHost] = React.useState('localhost');
  const dropdownRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      setCurrentHost(window.location.hostname);
    }
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedTenant = TENANTS.find((t) => t.hostname === currentHost) || TENANTS[0];

  const handleSelect = (targetHost: string) => {
    if (typeof window === 'undefined') return;
    if (targetHost === window.location.hostname) {
      setOpen(false);
      return;
    }
    // Navigate to new tenant subdomain on port 80 (or preserve custom port if non-standard)
    const protocol = window.location.protocol;
    const port = window.location.port ? `:${window.location.port}` : '';
    const path = window.location.pathname + window.location.search;
    // A tenant switch changes the hostname, so it requires a full document navigation.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `${protocol}//${targetHost}${port}${path}`;
  };

  return (
    <div className="relative inline-block text-left" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center space-x-2.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all shadow-xs ${
          isDark
            ? 'bg-slate-800 border-slate-700 text-white hover:bg-slate-750'
            : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
        }`}
      >
        <Building2 className="h-4 w-4 text-amber-500" />
        <div className="flex items-center space-x-1.5">
          <span>Tenant:</span>
          <span className="font-extrabold underline decoration-amber-500 decoration-2">{selectedTenant.label}</span>
        </div>
        <ChevronsUpDown className="h-3.5 w-3.5 opacity-60" />
      </button>

      {open && (
        <div className="absolute left-0 mt-2 w-72 rounded-xl bg-white border border-slate-200 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-150 p-2">
          <div className="px-2 py-1.5 text-slate-500 text-xs border-b border-slate-100 mb-1.5 flex items-center justify-between">
            <span>Select Local Tenant Partition</span>
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
          </div>
          <div className="space-y-1">
            {TENANTS.map((tenant) => {
              const active = tenant.hostname === currentHost;
              return (
                <button
                  key={tenant.hostname}
                  type="button"
                  onClick={() => handleSelect(tenant.hostname)}
                  className={`w-full flex items-center justify-between p-2 rounded-lg text-left transition-colors ${
                    active ? 'bg-amber-50 border border-amber-200 text-amber-950 font-bold' : 'hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold flex items-center space-x-1.5">
                      <span>{tenant.label}</span>
                      {active && <Check className="h-3.5 w-3.5 text-amber-600 shrink-0" />}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 mt-0.5">http://{tenant.hostname} (ID: {tenant.networkId})</div>
                  </div>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${tenant.color} shadow-2xs`}>
                    {tenant.badge}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 px-2 text-[10px] text-slate-600 leading-tight">
            <span className="font-semibold text-slate-800">Rule #12 Compliance:</span> Tenant context resolved from trusted hostname in Go Fiber RLS middleware.
          </div>
        </div>
      )}
    </div>
  );
}
