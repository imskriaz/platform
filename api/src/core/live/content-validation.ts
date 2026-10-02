import { LIVE_CONTENT_BOUNDS } from '@platform/extensions/live-events';
import type { LiveContentScope, LiveContentSource } from './content-types.ts';

export function liveScopeKey(scope: LiveContentScope): string { return `${scope.networkId}:${scope.siteId}`; }

export function liveContentScopes(values: readonly LiveContentScope[], maximum: number): readonly LiveContentScope[] {
  if (!Array.isArray(values) || values.length > maximum) throw new TypeError('Live content scope capacity exceeded.');
  const result = new Map<string, LiveContentScope>();
  for (const value of values) {
    if (!value || typeof value !== 'object' || Object.keys(value).some((key) => !['networkId', 'siteId'].includes(key))
      || typeof value.networkId !== 'string' || !/^[1-9]\d{0,18}$/u.test(value.networkId)
      || typeof value.siteId !== 'string' || !/^[1-9]\d{0,18}$/u.test(value.siteId)) throw new TypeError('Live content scope is invalid.');
    const scope = Object.freeze({ networkId: value.networkId, siteId: value.siteId });
    result.set(liveScopeKey(scope), scope);
  }
  return Object.freeze([...result.values()]);
}

export function liveContentTimeout(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > LIVE_CONTENT_BOUNDS.timeoutMs) throw new TypeError('Live content timeout is invalid.');
  return value;
}

export function liveContentSources(values: readonly LiveContentSource[]): readonly LiveContentSource[] {
  if (!Array.isArray(values) || values.length > LIVE_CONTENT_BOUNDS.sources) throw new TypeError('Live content source capacity exceeded.');
  const result = new Map<string, LiveContentSource>();
  for (const value of values) {
    if (!value || typeof value !== 'object' || Object.keys(value).some((key) => !['networkId', 'siteId', 'postId'].includes(key))
      || value.postId !== null && (typeof value.postId !== 'string' || !/^[1-9]\d{0,18}$/u.test(value.postId))) throw new TypeError('Live content source is invalid.');
    const scope = liveContentScopes([{ networkId: value.networkId, siteId: value.siteId }], 1)[0]!;
    result.set(`${liveScopeKey(scope)}:${value.postId ?? '*'}`, Object.freeze({ ...scope, postId: value.postId }));
  }
  return Object.freeze([...result.values()]);
}
