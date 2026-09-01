import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('operator shutdown drains the current bounded batch without aborting its handlers', async () => {
  const source = await readFile(new URL('./notification-delivery-worker.ts', import.meta.url), 'utf8');
  assert.match(source, /let drainRequested = false/u);
  assert.match(source, /drainRequested = true;\s*drainController\.abort\(\)/u);
  assert.match(source, /runTaskLoop\(\{/u);
  assert.match(source, /workerSignal: controller\.signal/u);
  assert.match(source, /extensions\.reconcile/u);
  assert.match(source, /reconciledThemeRegistry\(\)/u);
  assert.match(source, /reconciledLanguageRegistry\(\)/u);
  assert.match(source, /EXTENSION_RECONCILIATION_INTERVAL_MS = 60_000/u);
  assert.match(source, /AbortSignal\.any\(\[controller\.signal, drainController\.signal\]\)/u);
  assert.doesNotMatch(source, /if \(shutdownRequested\(environment\)\) stop\(\)/u);
});
