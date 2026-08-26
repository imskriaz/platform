import assert from 'node:assert/strict';
import test from 'node:test';
import { whatsappBaileysRuntime } from './runtime.ts';

test('validation composition cannot capture the live process runtime', () => {
  const validation = whatsappBaileysRuntime(
    { runTransaction: async () => { throw new Error('validation transaction'); } },
    { NODE_ENV: 'production' },
  );
  const live = whatsappBaileysRuntime(
    { runTransaction: async () => { throw new Error('live transaction'); } },
    process.env,
  );

  assert.notStrictEqual(validation, live);
  assert.strictEqual(
    whatsappBaileysRuntime(
      { runTransaction: async () => { throw new Error('replacement transaction'); } },
      process.env,
    ),
    live,
  );
});
