'use client';

import * as React from 'react';
import { AdminHeader } from '../../../components/AdminHeader';
import { DatabaseBrowser } from '../../../components/proto/DatabaseBrowser';

export default function DatabaseStudioPage() {
  return (
    <div className="flex h-screen flex-col bg-slate-950 text-white font-sans">
      <AdminHeader />
      <div className="flex-1 min-h-0 relative overflow-hidden">
        <DatabaseBrowser initialTab="rows" />
      </div>
    </div>
  );
}
