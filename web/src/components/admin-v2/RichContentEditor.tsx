'use client';

import { lazy, Suspense, useEffect, useState } from 'react';
import { useAdminTranslations } from './adminLocalization';

function LoadingRichContentEditor() {
  const __ = useAdminTranslations();
  return <div className="min-h-[458px] border border-[var(--border-strong)] bg-[var(--surface)]" aria-label={__('Loading rich content editor')} />;
}

const RichContentEditorClient = lazy(() => import('./RichContentEditorClient').then((loaded) => ({ default: loaded.RichContentEditorClient })));

export function RichContentEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return <LoadingRichContentEditor />;
  return <Suspense fallback={<LoadingRichContentEditor />}><RichContentEditorClient value={value} onChange={onChange} /></Suspense>;
}
