/** Transport announcements contain no business content; HTTP owns resynchronization. */
export const LIVE_PATH = '/live';
export const LIVE_PROTOCOL = 1;
export const LIVE_CLIENT_DEFAULTS = Object.freeze({ attempts: 10, reconnectDelayMs: 500,
  reconnectDelayMaxMs: 5000, timeoutMs: 5000, coalesceMs: 100, resyncIntervalMs: 60_000 });
export const LIVE_TOPICS = Object.freeze(['notifications', 'extensions', 'presentation', 'content'] as const);
export const LIVE_CONTENT_DEFAULTS = Object.freeze({ sources: 32, timeoutMs: 5000 });
export const LIVE_CONTENT_BOUNDS = Object.freeze({ sources: 256, scopes: 4096, timeoutMs: 10_000 });
export type LiveTopic = typeof LIVE_TOPICS[number];
export type LiveInvalidation = Readonly<{ protocol: 1; topic: LiveTopic; reason: 'change' | 'resync' }>;
export type InternalLiveChange = Readonly<
  { topic: 'notifications'; networkId: string; siteId: string | null; userId: string }
  | { topic: 'authorization'; userId: string }
  | { topic: 'scope'; networkId: string; siteId: string | null }
  | { topic: 'extensions' }
  | { topic: 'topology' }
  | { topic: 'presentation' | 'content'; networkId: string; siteId: string | null }
  | { topic: 'content-source'; networkId: string; siteId: string; postId: string | null }
>;
export function parseLiveChange(value: string): InternalLiveChange | undefined {
  if (value.length > 1024) return undefined;
  try {
    const input: unknown = JSON.parse(value);
    if (!input || typeof input !== 'object') return undefined;
    const event = input as Record<string, unknown>;
    if (event.topic === 'extensions') return { topic: 'extensions' };
    if (event.topic === 'topology') return { topic: 'topology' };
    if (!['notifications', 'authorization', 'scope', 'presentation', 'content', 'content-source'].includes(String(event.topic))) return undefined;
    if (['notifications', 'authorization'].includes(String(event.topic)) && (typeof event.userId !== 'string' || !/^[1-9]\d{0,18}$/u.test(event.userId))) return undefined;
    if (event.topic !== 'authorization' && (typeof event.networkId !== 'string' || !/^[1-9]\d{0,18}$/u.test(event.networkId)
      || event.siteId !== null && (typeof event.siteId !== 'string' || !/^[1-9]\d{0,18}$/u.test(event.siteId)))) return undefined;
    if (event.topic === 'authorization') return { topic: 'authorization', userId: event.userId as string };
    if (event.topic === 'scope') return { topic: 'scope', networkId: event.networkId as string, siteId: event.siteId as string | null };
    if (event.topic === 'content-source') return event.siteId === null
      || event.postId !== null && (typeof event.postId !== 'string' || !/^[1-9]\d{0,18}$/u.test(event.postId)) ? undefined
      : { topic: 'content-source', networkId: event.networkId as string, siteId: event.siteId as string, postId: event.postId as string | null };
    if (event.topic === 'presentation' || event.topic === 'content') return { topic: event.topic, networkId: event.networkId as string, siteId: event.siteId as string | null };
    return { topic: 'notifications', userId: event.userId as string,
      networkId: event.networkId as string, siteId: event.siteId as string | null };
  } catch { return undefined; }
}
