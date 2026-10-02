import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys, useAuthSession } from '@platform/api-client';
import { io } from 'socket.io-client';
import { LIVE_CLIENT_DEFAULTS, LIVE_PATH, LIVE_PROTOCOL, LIVE_TOPICS, type LiveInvalidation, type LiveTopic } from '@platform/extensions/live-events';
import { liveInvalidationKeys } from './invalidation';

/** One transport per mounted application; every reconnect refetches HTTP state. */
export function LiveUpdates({ sitePath }: { sitePath: string }) {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = session.data?.authenticated ? session.data.user?.id : undefined;
  useEffect(() => {
    if (!userId) return;
    const socket = io(window.location.origin, {
      path: LIVE_PATH, transports: ['websocket'], withCredentials: true,
      auth: { sitePath }, reconnectionAttempts: LIVE_CLIENT_DEFAULTS.attempts,
      reconnectionDelay: LIVE_CLIENT_DEFAULTS.reconnectDelayMs, reconnectionDelayMax: LIVE_CLIENT_DEFAULTS.reconnectDelayMaxMs,
      timeout: LIVE_CLIENT_DEFAULTS.timeoutMs, autoConnect: false,
    });
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const topics = new Set<LiveTopic>();
    let fullResync = false;
    const resync = (topic?: LiveTopic) => {
      if (topic) topics.add(topic); else fullResync = true;
      if (refreshTimer) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = undefined;
        const keys = fullResync ? liveInvalidationKeys() : [...topics].flatMap((topic) => liveInvalidationKeys(topic));
        fullResync = false; topics.clear();
        const unique = new Map(keys.map((queryKey) => [JSON.stringify(queryKey), queryKey]));
        for (const queryKey of unique.values()) void queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false });
      }, LIVE_CLIENT_DEFAULTS.coalesceMs);
    };
    let retries = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    const scheduleReconnect = () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.session }, { cancelRefetch: false }).then(() => {
        if (disposed || socket.connected || socket.active || reconnectTimer || retries >= LIVE_CLIENT_DEFAULTS.attempts) return;
        const current = queryClient.getQueryData<{ authenticated: boolean; user?: { id: string } }>(queryKeys.session);
        if (!current?.authenticated || current.user?.id !== userId) return;
        reconnectTimer = setTimeout(() => {
          reconnectTimer = undefined;
          if (!disposed) socket.connect();
        }, Math.min(LIVE_CLIENT_DEFAULTS.reconnectDelayMaxMs, LIVE_CLIENT_DEFAULTS.reconnectDelayMs * 2 ** retries++));
      });
    };
    socket.on('connect', () => { retries = 0; resync(); });
    socket.on('disconnect', scheduleReconnect);
    socket.on('connect_error', scheduleReconnect);
    socket.io.on('reconnect_failed', scheduleReconnect);
    socket.on('invalidate', (event: LiveInvalidation) => {
      if (event?.protocol === LIVE_PROTOCOL && LIVE_TOPICS.includes(event.topic)
        && ['change', 'resync'].includes(event.reason)) resync(event.reason === 'resync' ? undefined : event.topic);
    });
    const reconnect = () => { if (!socket.connected) socket.connect(); resync(); };
    window.addEventListener('online', reconnect);
    const visibility = () => { if (document.visibilityState === 'visible') reconnect(); };
    document.addEventListener('visibilitychange', visibility);
    socket.connect();
    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (refreshTimer) clearTimeout(refreshTimer);
      window.removeEventListener('online', reconnect);
      document.removeEventListener('visibilitychange', visibility);
      socket.io.off('reconnect_failed', scheduleReconnect);
      socket.removeAllListeners(); socket.disconnect();
    };
  }, [userId, sitePath, queryClient]);
  // Volatile announcements are hints. Bounded anti-entropy also corrects a
  // missed event while connected, and remains available during broker outages.
  useEffect(() => {
    const refreshPublic = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        for (const queryKey of liveInvalidationKeys(undefined, false)) void queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false });
      }
    };
    if (!userId) {
      window.addEventListener('online', refreshPublic);
      document.addEventListener('visibilitychange', refreshPublic);
    }
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        for (const queryKey of liveInvalidationKeys(undefined, Boolean(userId))) void queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false });
      }
    }, LIVE_CLIENT_DEFAULTS.resyncIntervalMs);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', refreshPublic);
      document.removeEventListener('visibilitychange', refreshPublic);
    };
  }, [userId, sitePath, queryClient]);
  return null;
}
