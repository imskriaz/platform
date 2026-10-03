/** Published façade: bundles externalize this exact module, never bundle React. */
import * as React from 'react';
export { React };
export { createElement, Fragment, useState, useEffect, useMemo, useRef, useCallback } from 'react';
export { Button, Input, Textarea, Card, CardContent, CardTitle, LoadingState, ErrorState } from '@platform/ui';
import { createElement as element, type ComponentType, type ReactNode } from 'react';
import type { PluginApplicationDescriptor, PluginApplicationResult, PluginApplicationSettings, PluginRecordSnapshot, PluginRecordPage,
  PluginRecordDeletion, CreatePluginRecordInput, ReplacePluginRecordInput, TranslatePluginRecordInput } from '@platform/api-client';
import type { PluginScalar } from '@platform/extensions';

export type { PluginRecordSnapshot, PluginRecordPage } from '@platform/api-client';
export type PluginRecordClient = Readonly<{
  list(tableKey: string, input: Readonly<{ locale?: string; fields?: readonly string[]; afterId?: string; limit?: number }>, signal: AbortSignal): Promise<PluginRecordPage>;
  get(tableKey: string, id: string, locale: string | undefined, signal: AbortSignal): Promise<PluginRecordSnapshot>;
  create(tableKey: string, input: CreatePluginRecordInput, signal: AbortSignal): Promise<PluginRecordSnapshot>;
  replace(tableKey: string, id: string, input: ReplacePluginRecordInput, signal: AbortSignal): Promise<PluginRecordSnapshot>;
  delete(tableKey: string, id: string, revision: string, signal: AbortSignal): Promise<PluginRecordDeletion>;
  translate(tableKey: string, id: string, locale: string, fieldKey: string, input: TranslatePluginRecordInput, signal: AbortSignal): Promise<PluginRecordSnapshot>;
  reset(tableKey: string, id: string, locale: string, fieldKey: string, revision: string, signal: AbortSignal): Promise<PluginRecordSnapshot>;
}>;

export type PluginUiScreenProps = Readonly<{
  descriptor: PluginApplicationDescriptor;
  screenKey: string;
  settings: PluginApplicationSettings;
  /** Admitted viewer-Language data for presentation. Operation revision and
   * host configuration continue using settings, the primary resource view. */
  localizedSettings: PluginApplicationSettings;
  /** The host pins owner, version and registration lifetime on every request. */
  records: PluginRecordClient;
  locale: string;
  setDirty(dirty: boolean): void;
  selectedRecordId: string | null;
  selectRecord(id: string | null): void;
  translate(message: string): string;
  /** Calls only operations owned by this authorized signed application snapshot. */
  invoke(operationKey: string, input: Readonly<Record<string, PluginScalar>>, signal: AbortSignal): Promise<PluginApplicationResult>;
  /** Explicitly review and discard unresolved intent. False means keep the original command. Ordinary input edits must not call this. */
  discardOperation(operationKey: string): boolean;
}>;
export type PluginUiRegistration = Readonly<{
  /** Abort listeners release any resources allocated while registering. */
  signal: AbortSignal;
  registerScreen(key: string, screen: ComponentType<PluginUiScreenProps>): void;
}>;
export type PluginUiModule = Readonly<{
  sdkVersion: 1;
  register(scope: PluginUiRegistration): void;
}>;

/** Layout classes are shipped by the host SDK, independent of Plugin source scans. */
export function Stack({ children }: { children: ReactNode }) { return element('div', { className: 'plugin-ui-stack' }, children); }
export function FieldLabel({ controlId, label, children }: { controlId: string; label: string; children: ReactNode }) { return element('label', { htmlFor: controlId, className: 'plugin-ui-stack' }, element('span', null, label), children); }
export function ResultList({ items }: { items: readonly { key: string; label: string; value: string | number | boolean }[] }) {
  return element('dl', { className: 'plugin-ui-stack', 'aria-live': 'polite' }, ...items.map((item) => element('div', { key: item.key }, element('dt', { className: 'plugin-ui-result-label' }, item.label), element('dd', { className: 'plugin-ui-result-value' }, String(item.value)))));
}
