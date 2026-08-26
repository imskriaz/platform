'use client';

import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@alumnicommons/ui';
import { useState } from 'react';
import { scopedLifecycleAction, type ScopedLifecycleResource } from './scopedLifecycleUI';
import { useAdminTranslations } from './adminLocalization';

export type LifecycleResource = ScopedLifecycleResource & { name: string; revision: string };
export type DesiredLifecycleState = 'inherit' | 'enabled' | 'disabled';

/** Enabling a resource with inactive dependencies may also change their state. */
export function lifecycleRequiresConfirmation(resource: LifecycleResource, desiredState: DesiredLifecycleState) {
  return desiredState === 'enabled' && resource.blockers.some(({ code }) => code === 'dependency_inactive');
}

export function LifecycleActions({ resource, scopeType, onChange }: { resource: LifecycleResource; scopeType: 'site' | 'network' | 'platform'; onChange: (state: DesiredLifecycleState) => void }) {
  const __ = useAdminTranslations();
  const action = scopedLifecycleAction(resource, scopeType);
  if (action.statusLabel) return <span className="text-xs text-[var(--text-secondary)]">{__(action.statusLabel)}</span>;
  return <>
    {action.desiredState && <button className="underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" type="button" disabled={action.disabled} onClick={() => onChange(action.desiredState!)}>{__(action.desiredState === 'enabled' ? 'Activate' : 'Deactivate')}</button>}
    {action.inheritAllowed && <button className="underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" type="button" onClick={() => onChange('inherit')}>{__('Use inherited')}</button>}
  </>;
}

export function LifecycleConfirmation({ resource, desiredState, scopeLabel, pending, onCancel, onConfirm }: { resource: LifecycleResource | null; desiredState: DesiredLifecycleState | null; scopeLabel: string; pending: boolean; onCancel: () => void; onConfirm: () => void }) {
  const __ = useAdminTranslations();
  const label = desiredState === 'enabled' ? 'Activate' : desiredState === 'disabled' ? 'Deactivate' : 'Use inherited setting';
  const dependencyNotice = desiredState === 'enabled' && resource?.blockers.some(({ code }) => code === 'dependency_inactive' || code === 'dependency_unavailable');
  return <Dialog open={Boolean(resource && desiredState)} onOpenChange={(open) => !open && onCancel()}><DialogContent closeDisabled={pending}>
    <DialogHeader><DialogTitle>{__(label)} {resource?.name}?</DialogTitle><DialogDescription>{dependencyNotice ? __('Required dependencies will be activated as part of this change.') : __('This changes availability for {scope}.', { scope: scopeLabel })}</DialogDescription></DialogHeader>
    <DialogFooter><Button type="button" variant="outline" disabled={pending} onClick={onCancel}>{__('Cancel')}</Button><Button type="button" disabled={pending} onClick={onConfirm}>{__(pending ? 'Saving…' : label)}</Button></DialogFooter>
  </DialogContent></Dialog>;
}

export function useLifecycleSelection<T extends LifecycleResource>() {
  return useState<{ resource: T; desiredState: DesiredLifecycleState } | null>(null);
}
