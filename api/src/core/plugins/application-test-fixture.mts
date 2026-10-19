import { PluginTaskRetiredError } from './application-broker.ts';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { PoolClient } from 'pg';
import { parsePluginManifest } from '@platform/extensions';
import type { PluginTransactionRunner } from './types.ts';
import type { AdminRequestContext } from '../admin-control/types.ts';
import { TaskQueueFullError } from '../tasks/repository.ts';
import { resolveWorkspaceExtension } from '../../../../core/extensions/scripts/workspace-extensions.mjs';

// Numeric-only database vectors deliberately declare one field. The complete
// packaged reference, text/locale lifecycle and real source projection have
// independent acceptance coverage; this fixture does not stand in for them.
const numericSource = JSON.parse(readFileSync(path.join(await resolveWorkspaceExtension('plugin', 'text-analysis'), 'manifest.json'), 'utf8'));
numericSource.application.settings = numericSource.application.settings.filter((field: { kind: string }) => field.kind === 'integer');
numericSource.application.messages = numericSource.application.messages.filter((message: string) => message !== 'Heading');
export const applicationManifest = parsePluginManifest(numericSource);
export const applicationContext = { tenant: { network_id: '1', site_id: '2' }, actor: { userId: '3' },
  transactionContext: { networkId: '1', siteId: '2' } } as AdminRequestContext;
export function applicationDatabase() {
  const options = { generation: '9' as string | null, enabled: true, activeSite: true, queueFull: false, failStorage: false, requesterActive: true,
    siteIds: ['2'], disabledSiteIds: [] as string[], failEnqueueAt: 0, retireEnqueueAt: 0 };
  let enqueueAttempts = 0, progressClock = 0;
  let cursors = new Map<string,{index:number;updated:number;version:string|null;generation:string|null}>();
  const cursorKey = (values: readonly unknown[]) => `${values[0]}:${values[1]}:${values[2]}`;
  let jobs = new Map<string, { id: string; payload: Record<string, unknown>; queue: string; network: string; site: string }>();
  const query = async (sql: string, values: readonly unknown[] = []) => {
    if (options.failStorage) throw new Error('storage unavailable');
    if (sql.includes('lock_current_requester')) return { rows: options.requesterActive ? [{ platform_admin:false,network_admin:false }] : [], rowCount: options.requesterActive ? 1 : 0 };
    if (sql.includes('SELECT task_index,plugin_version')) {const saved=cursors.get(cursorKey(values));return {rows:saved?[{task_index:saved.index,plugin_version:saved.version,plugin_generation:saved.generation}]:[],rowCount:saved?1:0};}
    if (sql.includes('WITH current_site')) { if (options.siteIds.includes(String(values[2]))) cursors.set(cursorKey(values), { index: 0, updated: ++progressClock, version: null, generation: null }); return { rows: [], rowCount: 1 }; }
    if (sql.includes('INSERT INTO plugin_task_schedule_cursors')) { cursors.set(cursorKey(values),{index:Number(values[3]),updated:++progressClock,version:String(values[4]),generation:String(values[5])}); return {rows:[],rowCount:1}; }
    if (sql.includes('plugin_application_generation')) return { rows: [{ generation: options.generation, plugin_key: 'text-analysis' }], rowCount: 1 };
    if (sql.includes('SELECT 1 FROM sites')) return { rows: options.activeSite ? [{}] : [], rowCount: options.activeSite ? 1 : 0 };
    if (sql.includes('lock_active_site(')) return { rows: [{ active: options.activeSite }], rowCount: 1 };
    if (sql.includes('SELECT site.id::TEXT')) {
      const sites=options.siteIds.map(id=>({id,network_id:'1',progress:cursors.get(`${values[1]}:1:${id}`)}));
      sites.sort((a,b)=>Number(!(a.progress?.index)) - Number(!(b.progress?.index))
        || (a.progress?.updated ?? 0)-(b.progress?.updated ?? 0) || Number(a.id)-Number(b.id));
      const rows=sites.slice(0,Number(values[0])).map(({id,network_id})=>({id,network_id}));
      return {rows,rowCount:rows.length};
    }
    if (sql.includes('FROM plugins AS plugin')) {
      const rows=options.siteIds.filter((site_id)=>values[0]==='1'&&values[1]===site_id&&Array.isArray(values[2])&&values[2].includes('text-analysis'))
        .map((site_id)=>({network_id:'1',site_id,network_depth:0,plugin_key:'text-analysis',status:options.enabled && !options.disabledSiteIds.includes(site_id)?'enabled':'disabled'}));
      return {rows,rowCount:rows.length};
    }
    if (/^\s*SELECT network_id::TEXT\s+FROM network_ancestor_chain/u.test(sql)) return { rows: [{ network_id: '1' }], rowCount: 1 };
    if (sql.includes('FROM effective_plugin_setting_sources')) return { rows: [], rowCount: 0 };
    if (sql.includes('SELECT payload FROM background_tasks')) return { rows: jobs.has(String(values[0])) ? [{ payload: jobs.get(String(values[0]))!.payload }] : [], rowCount: jobs.has(String(values[0])) ? 1 : 0 };
    if (sql.includes('INSERT INTO background_tasks')) {
      enqueueAttempts += 1;
      if (options.retireEnqueueAt === enqueueAttempts) { options.disabledSiteIds.push(String(values[4])); throw new PluginTaskRetiredError(); }
      if (options.failEnqueueAt === enqueueAttempts) throw new Error('enqueue storage failure');
      if (options.queueFull) throw new TaskQueueFullError();
      const key = String(values[8]);
      jobs.set(key, { id: String(jobs.size + 1), payload: JSON.parse(String(values[2])), queue: String(values[1]), network: String(values[3]), site: String(values[4]) });
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('currval(')) return { rows: [{ id: String(jobs.size) }], rowCount: 1 };
    return { rows: [], rowCount: 1 };
  };
  const runTransaction: PluginTransactionRunner = async (context, operation) => {
    const assertActive = () => { context.assertActive?.(); context.signal?.throwIfAborted(); };
    assertActive();
    const before = structuredClone(jobs);
    const cursorBefore = structuredClone(cursors);
    try {
      const result = await operation({ query } as unknown as PoolClient);
      assertActive();
      return result;
    }
    catch (error) { jobs = before; cursors = cursorBefore; throw error; }
  };
  return { options, runTransaction, jobs: () => [...jobs.values()], cursors: () => new Map(cursors), enqueueAttempts: () => enqueueAttempts };
}
