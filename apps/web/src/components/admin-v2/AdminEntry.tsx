'use client';

import { LockKeyhole, RefreshCw, ShieldX } from 'lucide-react';
import { Button } from '@alumnicommons/ui';
import { useAdminContext } from '@alumnicommons/api-client';
import { AdminShell } from './AdminShell';
import { AdminWorkspace } from './AdminWorkspace';
import type { AdminScope } from './types';

const scopeOrder: AdminScope[] = ['platform', 'network', 'site'];

export function AdminEntry() {
  const context = useAdminContext();

  if (context.isLoading) {
    return <div className="grid min-h-screen place-items-center bg-slate-100"><div className="text-center"><span className="mx-auto block h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-teal-600" /><p className="mt-3 text-xs font-semibold text-slate-500">Resolving administrative access…</p></div></div>;
  }

  if (context.error || !context.data) {
    return <AccessState icon={LockKeyhole} title="Administrator sign-in required" message={context.error?.message ?? 'Authenticate with an authorized Platform, Network, or Site administrator account.'} onRetry={() => context.refetch()} />;
  }

  const scope = scopeOrder.find((candidate) => context.data.scopes.some((item) => item.type === candidate));
  if (!scope) {
    return <AccessState icon={ShieldX} title="No administration access" message="This account has no administrative role for the Network or Site resolved from this domain." onRetry={() => context.refetch()} />;
  }

  return <AdminShell scope={scope}><AdminWorkspace scope={scope} /></AdminShell>;
}

function AccessState({ icon: Icon, title, message, onRetry }: { icon: typeof LockKeyhole; title: string; message: string; onRetry: () => void }) {
  return <div className="grid min-h-screen place-items-center bg-slate-100 p-6"><div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-50 text-amber-700"><Icon size={22} /></span><h1 className="mt-4 text-lg font-bold text-slate-950">{title}</h1><p className="mt-2 text-sm leading-6 text-slate-500">{message}</p><Button className="mt-5" size="sm" onClick={onRetry}><RefreshCw size={14} className="mr-1.5" />Try again</Button></div></div>;
}
