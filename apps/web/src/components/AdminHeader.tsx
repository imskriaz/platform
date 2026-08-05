'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShieldAlert, Users, FileText, Activity, Lock, ArrowLeft, Database } from 'lucide-react';
import { Badge } from '@alumnicommons/ui';
import { useApiInfo } from '@alumnicommons/api-client';
import { TenantSwitcher } from './TenantSwitcher';

export function AdminHeader() {
  const pathname = usePathname();
  const { data: apiInfo, isLoading, error } = useApiInfo();

  const navItems = [
    { label: 'Admin Dashboard', href: '/admin', icon: Activity },
    { label: 'Database (Supabase Studio)', href: '/admin/database', icon: Database },
    { label: 'Identity & Tenant Control', href: '/admin/directory', icon: Users },
    { label: 'Content & Workflow Moderation', href: '/admin/content', icon: FileText },
  ];

  return (
    <header className="sticky top-0 z-50 w-full border-b border-slate-700 bg-slate-900 text-white shadow-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center space-x-6">
          <Link href="/admin" className="flex items-center space-x-2.5 font-bold tracking-tight text-white text-lg hover:opacity-90 transition-opacity">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-600 text-white shadow-xs">
              <Lock className="h-5 w-5" />
            </div>
            <span>AlumniCommons<span className="text-red-500 font-normal">Admin</span></span>
          </Link>
          
          <nav className="hidden md:flex items-center space-x-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center space-x-2 px-3.5 py-2 rounded-md text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-red-950 text-red-300 border border-red-800 font-semibold'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${isActive ? 'text-red-400' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center space-x-3">
          <TenantSwitcher isDark={true} />

          <Link href="/" className="flex items-center space-x-1.5 text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 px-3 py-1.5 rounded-md border border-slate-700 transition-colors">
            <ArrowLeft className="h-3.5 w-3.5 text-teal-400" />
            <span>Member Site</span>
          </Link>

          <div className="flex items-center space-x-1.5">
            <ShieldAlert className="h-4 w-4 text-red-500" />
            <span className="text-xs font-semibold text-slate-300 hidden sm:inline">Network:</span>
            {isLoading ? (
              <Badge variant="secondary" className="animate-pulse bg-slate-700 text-slate-300">Connecting...</Badge>
            ) : error || !apiInfo ? (
              <Badge variant="destructive" className="text-xs">API Offline</Badge>
            ) : (
              <Badge className="bg-red-700 text-white font-mono text-xs font-bold px-2 py-0.5 shadow-xs">
                ID: {apiInfo.network_id || '1'} (Superuser)
              </Badge>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
