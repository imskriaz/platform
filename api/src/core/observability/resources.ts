import { monitorEventLoopDelay } from 'node:perf_hooks';
import { databasePool } from '../../database/pool.ts';
import { isolatedPluginResourceSnapshot } from '../plugins/supervisor.ts';
import { pluginOperationResourceSnapshot } from '../plugins/operation-admission.ts';

type PoolResources = { totalCount: number; idleCount: number; waitingCount: number };
type State = typeof globalThis & { platformResourceMonitor?: ReturnType<typeof monitorEventLoopDelay> };

export function startResourceMonitoring(): void {
  pluginOperationResourceSnapshot();
  const state = globalThis as State;
  if (state.platformResourceMonitor) return;
  state.platformResourceMonitor = monitorEventLoopDelay({ resolution: 20 });
  state.platformResourceMonitor.enable();
}

export function stopResourceMonitoring(): void {
  const state = globalThis as State;
  state.platformResourceMonitor?.disable();
  delete state.platformResourceMonitor;
}

/** Protected process-local counters only; never label with users or URLs. */
export function resourceSnapshot(pool: () => PoolResources = databasePool) {
  const memory = process.memoryUsage();
  const cpu = process.cpuUsage();
  const histogram = (globalThis as State).platformResourceMonitor;
  const milliseconds = (value: number | undefined) => value !== undefined && Number.isFinite(value) ? Math.max(0, value / 1_000_000) : 0;
  let database: PoolResources | undefined;
  try { database = pool(); } catch { /* configuration unavailable is explicit */ }
  return {
    uptime_seconds: process.uptime(), rss_bytes: memory.rss, heap_used_bytes: memory.heapUsed,
    heap_total_bytes: memory.heapTotal, external_bytes: memory.external, array_buffer_bytes: memory.arrayBuffers,
    cpu_user_microseconds: cpu.user, cpu_system_microseconds: cpu.system,
    event_loop_p95_ms: milliseconds(histogram?.percentile(95)),
    event_loop_p99_ms: milliseconds(histogram?.percentile(99)), event_loop_max_ms: milliseconds(histogram?.max),
    pool_available: database !== undefined, pool_total: database?.totalCount ?? 0,
    pool_idle: database?.idleCount ?? 0, pool_waiting: database?.waitingCount ?? 0,
    plugin_workers: isolatedPluginResourceSnapshot(),
    plugin_operations: pluginOperationResourceSnapshot(),
  };
}
