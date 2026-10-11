// Isolated operational filesystem faults; never imported by the production CLI.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';

const [rootArgument, scenarioArgument] = process.argv.slice(2);
const root = path.resolve(rootArgument);
const scenario = JSON.parse(scenarioArgument);
assert.ok(['marker', 'output', 'lock'].includes(scenario.target));
assert.ok(['write', 'sync', 'close', 'unlink', 'recover'].includes(scenario.method));
const target = path.join(root, { marker: '.platform-scaffold.json', output: 'src/example.ts', lock: '.platform-scaffold-recovery' }[scenario.target]);
const originalOpen = fs.open;
const originalUnlink = fs.unlink;
const originalWriteFile = fs.writeFile;
let faults = 0;
let cleanupFaults = 0;
let concurrentFailure;
function diskFull(operation) { return Object.assign(new Error(`Injected ENOSPC during ${operation}`), { code: 'ENOSPC' }); }

fs.open = async function (filename, ...options) {
  const handle = await originalOpen.call(fs, filename, ...options);
  if (path.resolve(String(filename)) !== target || options[0] !== 'wx') return handle;
  const originalWrite = handle.writeFile.bind(handle);
  const originalSync = handle.sync.bind(handle);
  const originalClose = handle.close.bind(handle);
  handle.writeFile = async function (content, ...writeOptions) {
    if (scenario.method !== 'write' || faults) return originalWrite(content, ...writeOptions);
    faults++;
    await originalWrite(Buffer.from(content).subarray(0, 5));
    if (scenario.foreign) await originalWriteFile.call(fs, path.join(root, 'foreign.txt'), 'preserve');
    throw diskFull('write');
  };
  handle.sync = async function () {
    if (scenario.method !== 'sync' || faults) return originalSync();
    faults++;
    throw diskFull('sync');
  };
  handle.close = async function () {
    // Settle the real descriptor even when close reports an injected failure.
    await originalClose();
    if (scenario.method === 'close' && !faults) { faults++; throw diskFull('close'); }
    if (scenario.closeAlsoFails) throw diskFull('close');
  };
  return handle;
};
fs.unlink = async function (filename) {
  if (scenario.method === 'unlink' && path.resolve(String(filename)) === target && !faults) {
    faults++;
    if (scenario.concurrent) {
      const { recoverScaffold } = await import('./scaffold-target.mjs');
      try { await recoverScaffold(root, scenario.token); }
      catch (error) { concurrentFailure = error.message; }
      assert.match(concurrentFailure ?? '', /already active/u);
    }
    throw diskFull('unlink');
  }
  if (scenario.cleanupFails && path.resolve(String(filename)) === target && faults) {
    cleanupFaults++;
    throw diskFull('cleanup');
  }
  return originalUnlink.call(fs, filename);
};
syncBuiltinESMExports();

function errors(error) {
  return [{ name: error.name, code: error.code ?? null, message: error.message },
    ...(error instanceof AggregateError ? error.errors.flatMap(errors) : [])];
}
try {
  const { createScaffold, recoverScaffold } = await import('./scaffold-target.mjs');
  const result = scenario.target === 'lock' || ['unlink', 'recover'].includes(scenario.method)
    ? await recoverScaffold(root, scenario.token)
    : await createScaffold(root, new Map([['src/example.ts', 'expected']]));
  process.stdout.write(`${JSON.stringify({ success: true, faults, cleanupFaults, concurrentFailure, result })}\n`);
} catch (error) {
  process.stdout.write(`${JSON.stringify({ success: false, faults, cleanupFaults, concurrentFailure, errors: errors(error) })}\n`);
  process.exitCode = 1;
} finally {
  fs.open = originalOpen;
  fs.unlink = originalUnlink;
  syncBuiltinESMExports();
}
