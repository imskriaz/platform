'use client';

import dynamic from 'next/dynamic';
import { useAdminTranslations } from './adminLocalization';

function LoadingRichContentEditor() {
  const __ = useAdminTranslations();
  return <div className="min-h-[458px] border border-[var(--border-strong)] bg-white" aria-label={__('Loading rich content editor')} />;
}

const RichContentEditorClient = dynamic(
  () => import('./RichContentEditorClient').then((loaded) => loaded.RichContentEditorClient),
  {
    ssr: false,
    loading: LoadingRichContentEditor,
  },
);

export function RichContentEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <RichContentEditorClient value={value} onChange={onChange} />;
}
