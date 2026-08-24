import assert from 'node:assert/strict';
import test from 'node:test';
import { WhatsAppBaileysSocketCoordinator } from './coordinator.ts';
import { WhatsAppBaileysUnavailableError } from './errors.ts';

test('serializes a channel and bounds how long queued work can wait', async () => {
  const coordinator = new WhatsAppBaileysSocketCoordinator(1, 10);
  let release!: () => void;
  const held = coordinator.run('channel-1', () => new Promise<void>((resolve) => { release = resolve; }));
  await new Promise((resolve) => setImmediate(resolve));
  await assert.rejects(
    coordinator.run('channel-1', async () => undefined),
    WhatsAppBaileysUnavailableError,
  );
  release();
  await held;
});

test('enforces the fixed socket resource bounds', () => {
  assert.throws(() => new WhatsAppBaileysSocketCoordinator(0));
  assert.throws(() => new WhatsAppBaileysSocketCoordinator(17));
});
