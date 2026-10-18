'use client';

import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { useAdminTranslations } from './adminLocalization';

function LoadingRichContentEditor() {
  const __ = useAdminTranslations();
  return <div className="min-h-[458px] border border-[var(--border-strong)] bg-[var(--surface)]" aria-label={__('Loading rich content editor')} />;
}

const RichContentEditorClient = lazy(() => import('./RichContentEditorClient').then((loaded) => ({ default: loaded.RichContentEditorClient })));

export type RichContentEditorProps = Readonly<{ value: string; onChange: (value: string) => void; disabled?: boolean; embedded?: boolean; ownerKey?: string; onValidityChange?: (valid: boolean) => void; onUndoRedo?: (direction: 'undo' | 'redo') => void }>;

export function RichContentEditor(props: RichContentEditorProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return <LoadingRichContentEditor />;
  return <RichEditorBoundary key={props.ownerKey} onValidityChange={props.onValidityChange}><Suspense fallback={<LoadingRichContentEditor />}><RichContentEditorClient {...props} /></Suspense></RichEditorBoundary>;
}


class RichEditorBoundary extends Component<{ children: ReactNode; onValidityChange?: (valid: boolean) => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onValidityChange?.(false); }
  render() { return this.state.failed ? <RichEditorFailure /> : this.props.children; }
}
function RichEditorFailure() { const __ = useAdminTranslations(); return <p role="alert">{__('The rich editor could not be loaded. Your content is preserved. Reload this page to retry.')}</p>; }
