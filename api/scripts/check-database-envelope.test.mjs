import assert from 'node:assert/strict';
import test from 'node:test';

import {
  constrainedDatabaseEnvelope,
  inspectDatabaseEnvelope,
  settingValue,
} from './check-database-envelope.mjs';

const constrainedRows = [
  ['autovacuum_work_mem', '32768', 'kB'],
  ['jit', 'off', null],
  ['maintenance_work_mem', '32768', 'kB'],
  ['max_connections', '40', null],
  ['max_parallel_workers', '2', null],
  ['max_parallel_workers_per_gather', '1', null],
  ['max_worker_processes', '4', null],
  ['shared_buffers', '8192', '8kB'],
  ['wal_buffers', '512', '8kB'],
  ['work_mem', '2048', 'kB'],
].map(([name, setting, unit]) => ({ name, setting, unit }));

test('accepts the managed constrained PostgreSQL settings', () => {
  assert.deepEqual(inspectDatabaseEnvelope(constrainedRows), { passed: true, violations: [] });
  assert.equal(constrainedDatabaseEnvelope.shared_buffers, 64 * 1024 ** 2);
});

test('reports every setting that can exceed the runtime memory and worker envelope', () => {
  const rows = constrainedRows.map((row) => {
    if (row.name === 'jit') return { ...row, setting: 'on' };
    if (row.name === 'max_connections') return { ...row, setting: '100' };
    if (row.name === 'shared_buffers') return { ...row, setting: '131072' };
    if (row.name === 'work_mem') return { ...row, setting: '8192' };
    return row;
  });
  const report = inspectDatabaseEnvelope(rows);

  assert.equal(report.passed, false);
  assert.ok(report.violations.some((violation) => violation.includes('max_connections is 100')));
  assert.ok(report.violations.some((violation) => violation.includes('shared_buffers is 1024 MiB')));
  assert.ok(report.violations.some((violation) => violation.includes('work_mem is 8 MiB')));
  assert.ok(report.violations.some((violation) => violation.includes('jit is on')));
});

test('checks inherited autovacuum memory against effective maintenance memory', () => {
  const rows = constrainedRows.map((row) => {
    if (row.name === 'autovacuum_work_mem') return { ...row, setting: '-1' };
    if (row.name === 'maintenance_work_mem') return { ...row, setting: '65536' };
    return row;
  });
  const report = inspectDatabaseEnvelope(rows);

  assert.equal(report.passed, false);
  assert.ok(report.violations.some((violation) => violation.includes('autovacuum_work_mem is 64 MiB')));
  assert.ok(report.violations.some((violation) => violation.includes('maintenance_work_mem is 64 MiB')));
});

test('converts PostgreSQL block and memory units without rounding away bytes', () => {
  assert.equal(settingValue({ name: 'shared_buffers', setting: '8192', unit: '8kB' }), 64 * 1024 ** 2);
  assert.equal(settingValue({ name: 'work_mem', setting: '2', unit: 'MB' }), 2 * 1024 ** 2);
  assert.throws(() => settingValue({ name: 'unknown', setting: '1', unit: 'pages' }), /unsupported/u);
});
