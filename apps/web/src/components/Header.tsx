'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Layers, Users, FileText, Search, ShieldCheck } from 'lucide-react';
import { Badge } from '@alumnicommons/ui';
import { useApiInfo } from '@alumnicommons/api-client';
import { TenantSwitcher } from './TenantSwitcher';

export function Header() {
  const pathname = usePathname();
  const { data: apiInfo, isLoading, error } = useApiInfo();

  if (pathname?.startsWith('/admin')) {
    return null;
  }

  const navItems = [
    { label: 'Overview Dashboard', href: '/', icon: Layers },
    { label: 'Member Directory & Spaces', href: '/directory', icon: Users },
    { label: 'Content & Workflows', href: '/content', icon: FileText },
  ];

  return (
    <header className="sticky top-0 z-50 w-full border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/75 shadow-xs">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center space-x-6">
          <Link href="/" className="flex items-center space-x-2.5 font-bold tracking-tight text-slate-900 text-lg hover:opacity-90 transition-opacity">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-tr from-teal-600 to-teal-400 text-white shadow-sm">
              <span className="font-mono font-black text-xl">N</span>
            </div>
            <span>AlumniCommons<span className="text-teal-600 font-normal">Platform</span></span>
          </Link>
          
          <nav className="hidden md:flex items-center space-x-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center space-x-2 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-teal-50 text-teal-700 font-semibold'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${isActive ? 'text-teal-600' : 'text-slate-500'}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center space-x-3">
          <TenantSwitcher isDark={false} />

          <Link href="/admin" className="flex items-center space-x-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 px-3 py-1.5 rounded-md border border-slate-700 shadow-sm transition-colors">
            <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse"></span>
            <span>Admin Console (/admin)</span>
          </Link>

          <div className="flex items-center space-x-1.5">
            <ShieldCheck className="h-4 w-4 text-teal-600" />
            <span className="text-xs font-semibold text-slate-600 hidden sm:inline">Network:</span>
            {isLoading ? (
              <Badge variant="secondary" className="animate-pulse bg-slate-200">Checking...</Badge>
            ) : error || !apiInfo ? (
              <Badge variant="destructive" className="text-xs">Offline / Retrying</Badge>
            ) : (
              <Badge className="bg-teal-700 text-white shadow-xs font-mono text-xs font-bold px-2 py-0.5">
                ID: {apiInfo.network_id || '1'}
              </Badge>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
