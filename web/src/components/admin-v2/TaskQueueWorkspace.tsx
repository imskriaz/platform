'use client';

import {
  type BackgroundTaskStatus,
  type BackgroundTaskSummary,
  useAdminQueueHealth,
  useAdminTask,
  useAdminTasks,
  useReplayAdminTask,
  useRetryAdminTask,
  useShutdownAdminTaskWorker,
} from '@platform/api-client';
import {
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorState,
} from '@platform/ui';
import { Power, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { AdminListFilters, AdminListPagination, AdminListTable, AdminListToolbar, type AdminListColumn } from './AdminList';
import { AdminWorkspace } from './AdminWorkspace';
import { useAdminTranslations } from './adminLocalization';

const PAGE_SIZE = 50;
const STATUSES: readonly (BackgroundTaskStatus | 'all')[] = ['all', 'pending', 'running', 'failed', 'completed'];

export function TaskQueueWorkspace() {
  const __ = useAdminTranslations();
  const [status, setStatus] = useState<BackgroundTaskStatus | 'all'>('all');
  const [offset, setOffset] = useState(0);
  const [selectedId, setSelectedId] = useState('');
  const tasks = useAdminTasks({ status: status === 'all' ? undefined : status, limit: PAGE_SIZE, offset });
  const health = useAdminQueueHealth();
  const retry = useRetryAdminTask();
  const replay = useReplayAdminTask();
  const shutdown = useShutdownAdminTaskWorker();
  const mutationError = retry.error ?? replay.error ?? shutdown.error;

  const refresh = () => Promise.all([tasks.refetch(), health.refetch()]);
  const columns: readonly AdminListColumn<BackgroundTaskSummary>[] = [
    {
      key: 'task', header: __('Task'), primary: true, kind: 'text',
      render: (task) => <button type="button" className="font-medium text-[var(--accent)] hover:underline" onClick={() => setSelectedId(task.id)}>{task.task_type}<span className="block text-xs font-normal text-[var(--text-secondary)]">#{task.id}</span></button>,
    },
    { key: 'queue', header: __('Queue'), kind: 'text', render: (task) => task.queue_key },
    { key: 'status', header: __('Status'), kind: 'status', render: (task) => <TaskStatus status={task.status} /> },
    { key: 'attempts', header: __('Attempts'), kind: 'number', align: 'end', render: (task) => `${task.attempt_count}/${task.max_attempts}` },
    { key: 'available', header: __('Available'), kind: 'text', render: (task) => formatTimestamp(task.available_at) },
    {
      key: 'actions', header: __('Actions'), kind: 'actions', align: 'end',
      render: (task) => <div className="flex justify-end gap-1"><Button type="button" size="sm" variant="outline" onClick={() => setSelectedId(task.id)}>{__('Details')}</Button>{task.status === 'failed' && <Button type="button" size="sm" disabled={retry.isPending} onClick={() => retry.mutate(task.id)}>{__('Retry')}</Button>}<Button type="button" size="sm" variant="ghost" disabled={replay.isPending} onClick={() => replay.mutate(task.id)}>{__('Replay')}</Button></div>,
    },
  ];

  return (
    <AdminWorkspace
      title="Task queue"
      description="Inspect durable background work, attempt history, failures, and recent throughput."
      help="Retry continues a failed task. Replay creates a new task from the original input."
      action={<Button type="button" variant="outline" size="sm" disabled={tasks.isFetching || health.isFetching} onClick={refresh}><RefreshCw size={14} className={tasks.isFetching || health.isFetching ? 'animate-spin' : undefined} />{__('Refresh')}</Button>}
      filterControls={<AdminListFilters label="Task status">{STATUSES.map((value) => <button key={value} type="button" aria-pressed={status === value} className={status === value ? 'font-semibold' : 'text-[var(--accent)] hover:underline'} onClick={() => { setStatus(value); setOffset(0); }}>{__(value === 'all' ? 'All' : value)}</button>)}</AdminListFilters>}
      listControls={<AdminListToolbar label="tasks" total={tasks.data?.page.total} />}
    >
      <QueueHealthCards health={health.data} />
      <QueueWorkerPanel
        health={health.data}
        pending={shutdown.isPending}
        onShutdown={() => {
          if (globalThis.confirm(__('Stop this worker after its current task batch finishes?'))) shutdown.mutate();
        }}
      />
      {mutationError && <p className="mb-2 text-sm text-[var(--danger)]" role="alert">{mutationError.message}</p>}
      {tasks.error ? <ErrorState title={__('Task queue unavailable')} onRetry={() => tasks.refetch()} /> : (
        <>
          <AdminListTable listId="platform-task-queue" caption="Background tasks" items={tasks.data?.items ?? []} getRowKey={(task) => task.id} columns={columns} loading={tasks.isLoading} empty={__('No tasks match this filter.')} />
          <AdminListPagination label="Tasks" limit={PAGE_SIZE} offset={offset} total={tasks.data?.page.total ?? 0} onOffsetChange={setOffset} />
        </>
      )}
      <TaskDetailDialog taskId={selectedId} onClose={() => setSelectedId('')} onRetry={(taskId) => retry.mutate(taskId)} onReplay={(taskId) => replay.mutate(taskId)} pending={retry.isPending || replay.isPending} />
    </AdminWorkspace>
  );
}

function QueueWorkerPanel({ health, pending, onShutdown }: { health: ReturnType<typeof useAdminQueueHealth>['data']; pending: boolean; onShutdown: () => void }) {
  const __ = useAdminTranslations();
  const worker = health?.worker;
  const settings = health?.settings;
  return <section className="mb-3 flex flex-wrap items-center justify-between gap-3 border border-[var(--border-strong)] bg-[var(--surface)] p-3" aria-label={__('Worker status')}><div><p className="font-semibold text-[var(--text-primary)]">{__('Background worker')} · {__(worker?.state ?? 'stopped')}</p><p className="text-sm text-[var(--text-secondary)]">{worker?.heartbeat_at ? `${__('Last heartbeat')} ${formatTimestamp(worker.heartbeat_at)}` : __('No active heartbeat.')}{settings ? ` · ${settings.batch_size} ${__('tasks per batch')} · ${settings.poll_ms} ms ${__('poll')}` : ''}</p></div><Button type="button" size="sm" variant="outline" disabled={!worker?.healthy || pending} onClick={onShutdown}><Power size={14} />{pending ? __('Stopping…') : __('Graceful shutdown')}</Button></section>;
}

function QueueHealthCards({ health }: { health: ReturnType<typeof useAdminQueueHealth>['data'] }) {
  const __ = useAdminTranslations();
  const totals = health?.queues.reduce((result, queue) => ({ pending: result.pending + queue.pending, running: result.running + queue.running, failed: result.failed + queue.failed, completed: result.completed + queue.completed_last_hour }), { pending: 0, running: 0, failed: 0, completed: 0 });
  const values = [
    { label: __('Pending'), value: totals?.pending }, { label: __('Running'), value: totals?.running },
    { label: __('Failed'), value: totals?.failed }, { label: __('Completed in one hour'), value: totals?.completed },
  ];
  return <section className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label={__('Queue health')}>{values.map((item) => <div key={item.label} className="border border-[var(--border-strong)] bg-[var(--surface)] p-3"><p className="text-xs text-[var(--text-secondary)]">{item.label}</p><p className="text-xl font-semibold tabular-nums text-[var(--text-primary)]">{item.value ?? '—'}</p></div>)}</section>;
}

function TaskDetailDialog({ taskId, onClose, onRetry, onReplay, pending }: { taskId: string; onClose: () => void; onRetry: (taskId: string) => void; onReplay: (taskId: string) => void; pending: boolean }) {
  const __ = useAdminTranslations();
  const task = useAdminTask(taskId, { enabled: Boolean(taskId) });
  return <Dialog open={Boolean(taskId)} onOpenChange={(open) => !open && !pending && onClose()}><DialogContent className="max-w-[760px]" closeDisabled={pending}><DialogHeader><DialogTitle>{task.data ? task.data.task_type : __('Task details')}</DialogTitle><DialogDescription>{task.data ? `#${task.data.id} · ${task.data.queue_key}` : __('Loading task and attempt history…')}</DialogDescription></DialogHeader><DialogBody className="space-y-4">{task.error ? <ErrorState title={__('Task details unavailable')} onRetry={() => task.refetch()} /> : task.data ? <><div className="grid gap-2 sm:grid-cols-3"><Fact label={__('Status')} value={<TaskStatus status={task.data.status} />} /><Fact label={__('Attempts')} value={`${task.data.attempt_count}/${task.data.max_attempts}`} /><Fact label={__('Available')} value={formatTimestamp(task.data.available_at)} /></div><section><h3 className="mb-1 text-sm font-semibold">{__('Payload')}</h3><pre className="max-h-56 overflow-auto border border-[var(--border)] bg-[var(--surface-2)] p-3 text-xs">{JSON.stringify(task.data.payload, null, 2)}</pre></section><section><h3 className="mb-1 text-sm font-semibold">{__('Attempt history')}</h3>{task.data.attempts.length ? <ol className="divide-y divide-[var(--border)] border border-[var(--border)]">{task.data.attempts.map((attempt) => <li key={attempt.id} className="flex flex-wrap justify-between gap-2 p-3 text-sm"><span>#{attempt.attempt_number} · {__(attempt.outcome)}</span><span className="text-[var(--text-secondary)]">{attempt.duration_ms} ms{attempt.error_code ? ` · ${attempt.error_code}` : ''}</span></li>)}</ol> : <p className="text-sm text-[var(--text-secondary)]">{__('No attempts recorded.')}</p>}</section></> : <p aria-busy="true">{__('Loading…')}</p>}</DialogBody><DialogFooter><Button type="button" variant="outline" onClick={onClose} disabled={pending}>{__('Close')}</Button>{task.data?.status === 'failed' && <Button type="button" onClick={() => onRetry(taskId)} disabled={pending}>{__('Retry')}</Button>}<Button type="button" variant="secondary" onClick={() => onReplay(taskId)} disabled={pending || !task.data}>{__('Replay')}</Button></DialogFooter></DialogContent></Dialog>;
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) { return <div className="border border-[var(--border)] p-3"><p className="text-xs text-[var(--text-secondary)]">{label}</p><div className="mt-1 text-sm font-medium">{value}</div></div>; }
function TaskStatus({ status }: { status: BackgroundTaskStatus }) { return <Badge variant={status === 'failed' ? 'destructive' : status === 'running' ? 'default' : status === 'pending' ? 'secondary' : 'outline'}>{status}</Badge>; }
function formatTimestamp(value: string) { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)); }
