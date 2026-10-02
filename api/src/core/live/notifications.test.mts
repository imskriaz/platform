import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import type { Client } from 'pg';
import { LiveNotificationListener } from './notifications.ts';

test('listener drops malformed/wrong-channel envelopes and releases connection on stop', async () => {
  const states: boolean[] = [];
  let ended = 0;
  let changes = 0;
  const connection = Object.assign(new EventEmitter(), { connect: async () => {}, query: async (sql: string) => { assert.equal(sql, 'LISTEN platform_live'); }, end: async () => { ended += 1; } });
  const listener = new LiveNotificationListener(() => { changes += 1; }, (ready) => states.push(ready), () => connection as unknown as Client);
  listener.start();
  listener.start();
  await new Promise<void>((resolve) => setImmediate(resolve));
  connection.emit('notification', { channel: 'other', payload: '{"topic":"authorization","userId":"1"}' });
  connection.emit('notification', { channel: 'platform_live', payload: 'bad' });
  connection.emit('notification', { channel: 'platform_live', payload: '{"topic":"authorization","userId":"1"}' });
  assert.equal(changes, 1);
  await listener.stop();
  connection.emit('notification', { channel: 'platform_live', payload: '{"topic":"authorization","userId":"1"}' });
  assert.equal(changes, 1);
  assert.deepEqual(states, [true, false]);
  assert.equal(ended, 1);
});

test('broker failure during startup reconnects after the old connection settles', { timeout: 5000 }, async () => {
  let release!: () => void;
  const connecting = new Promise<void>((resolve) => { release = resolve; });
  let count = 0;
  const first = Object.assign(new EventEmitter(), { connect: () => connecting, query: async () => {}, end: async () => {} });
  const second = Object.assign(new EventEmitter(), { connect: async () => {}, query: async () => {}, end: async () => {} });
  const states: boolean[] = [];
  const listener = new LiveNotificationListener(() => {}, (value) => states.push(value), () => {
    count += 1; return (count === 1 ? first : second) as unknown as Client;
  });
  listener.start();
  first.emit('error', new Error('temporary broker loss'));
  await new Promise<void>((resolve) => setTimeout(resolve, 550));
  assert.equal(count, 1);
  release();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(count, 2);
  assert.deepEqual(states, [false, true]);
  await listener.stop();
});
