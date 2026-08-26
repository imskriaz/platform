'use client';

import dynamic from 'next/dynamic';

const RichContentEditorClient = dynamic(
  () => import('./RichContentEditorClient').then((loaded) => loaded.RichContentEditorClient),
  {
    ssr: false,
    loading: () => <div className="min-h-[458px] border border-[var(--border-strong)] bg-white" aria-label="Loading rich content editor" />,
  },
);

export function RichContentEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <RichContentEditorClient value={value} onChange={onChange} />;
}
