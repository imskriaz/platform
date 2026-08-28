'use client';

import type { AdminPlugin, AdminTheme } from '@platform/api-client';
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, ErrorState, LoadingState } from '@platform/ui';
import type { ReactNode, RefObject } from 'react';
import { SiteLink } from '@/components/SitePathProvider';
import { useAdminTranslations } from './adminLocalization';

type Scope = 'site' | 'network' | 'platform';
type Extension = AdminPlugin | AdminTheme;

export function ExtensionSettingsDialog({ family, resource, loading, error, action, returnFocusRef, onRetry, onClose }: {
  family: 'plugin' | 'theme';
  resource?: Extension;
  loading: boolean;
  error: boolean;
  action?: ReactNode;
  returnFocusRef: RefObject<HTMLElement | null>;
  onRetry: () => void;
  onClose: () => void;
}) {
  const __ = useAdminTranslations();
  const key = resource && (family === 'plugin' ? (resource as AdminPlugin).plugin_key : (resource as AdminTheme).theme_key);
  return <Dialog open={loading || error || Boolean(resource)} onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="h-[min(700px,calc(100dvh-2rem))] max-w-[min(960px,calc(100%-2rem))]" onCloseAutoFocus={(event) => {
      const target = returnFocusRef.current;
      if (!target?.isConnected) return;
      event.preventDefault();
      target.focus();
    }}>
      <DialogHeader>
        <DialogTitle>{resource ? `${resource.name} ${__('Settings')}` : __('Settings')}</DialogTitle>
        <DialogDescription>{resource ? __(resource.summary) : __(family === 'plugin' ? 'Plugin details' : 'Theme')}</DialogDescription>
      </DialogHeader>
      <DialogBody className="bg-[var(--surface-2)]">
        {loading ? <LoadingState message={__('Loading details…')} /> : error || !resource ? <ErrorState title={__('Details unavailable')} onRetry={onRetry} /> : <div className="grid gap-4 lg:grid-cols-2">
          <section className="border border-[var(--border)] bg-[var(--surface)] p-4">
            <h2 className="text-sm font-semibold">{__('Settings')}</h2>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <Info label={family === 'plugin' ? __('Plugin key') : __('Theme')} value={key ?? __('unavailable')} mono />
              <Info label={__('Version')} value={resource.version || __('unavailable')} mono />
              <Info label={__('Author')} value={resource.author || __('unavailable')} />
              <Info label={__('Status')} value={__(resource.effective_state === 'enabled' ? 'Active' : 'Inactive')} />
              <Info label={__('Source')} value={scopeLabel(resource.effective_source_scope?.scope_type ?? resource.selected_scope.scope_type, __)} />
            </dl>
          </section>
          <section className="border border-[var(--border)] bg-[var(--surface)] p-4">
            <h2 className="text-sm font-semibold">{__('Language Settings')}</h2>
            <p className="mt-2 text-sm leading-5 text-[var(--text-secondary)]">{__('Primary-language fallback; save to create this translation')}</p>
            <Button asChild size="sm" variant="outline" className="mt-4"><SiteLink href="/admin/languages">{__('Languages')}</SiteLink></Button>
          </section>
          {resource.blockers.length > 0 && <section className="border border-[var(--border-strong)] bg-[var(--surface)] p-4 lg:col-span-2">
            <h2 className="text-sm font-semibold">{__('Unavailable')}</h2>
            <ul className="mt-2 list-disc pl-5 text-sm text-[var(--text-secondary)]">{resource.blockers.map((blocker) => <li key={`${blocker.code}-${blocker.message}`}>{__(blocker.message)}</li>)}</ul>
          </section>}
        </div>}
      </DialogBody>
      <DialogFooter>{action}<Button variant="outline" onClick={onClose}>{__('Close')}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

function Info({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return <div><dt className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">{label}</dt><dd className={`mt-1 text-sm ${mono ? 'font-mono' : ''}`}>{value}</dd></div>;
}

function scopeLabel(scope: Scope, translate: (message: string) => string) {
  return translate(scope === 'site' ? 'Site' : scope === 'network' ? 'Network' : 'Platform');
}
