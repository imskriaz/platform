import { performance } from 'node:perf_hooks';
import { lstat, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const counters = ['manualFiles', 'registrationEdits', 'infrastructureLines', 'failedSetupAttempts', 'docsLookups'];
const phases = ['prepareMs', 'focusedAcceptanceMs', 'cleanupMs', 'environmentMs'];

/** The caller performs the real runbook; command waits do not measure agent authoring time. */
export async function measureScaffoldWorkflow({ workflow, mode, run, requirementsHash, environment,
  environmentMs = 0, prepare, focusedAcceptance, cleanup }) {
  const record = { workflow, mode, run, requirementsHash, environment, environmentMs,
    authoredTimeMeasured: false, prepareMs: 0, focusedAcceptanceMs: 0, cleanupMs: 0, passed: false,
    ...Object.fromEntries(counters.map((key) => [key, 0])) };
  validateRun(record);
  if (![prepare, focusedAcceptance, cleanup].every((value) => typeof value === 'function')) throw new TypeError('Benchmark requires real prepare, acceptance and cleanup callbacks.');
  let failure;
  let focusedStarted;
  const start = performance.now();
  try {
    const metrics = await prepare();
    record.prepareMs = performance.now() - start;
    for (const key of counters) record[key] = metrics?.[key] ?? 0;
    focusedStarted = performance.now();
    await focusedAcceptance();
    record.focusedAcceptanceMs = performance.now() - focusedStarted;
    record.passed = true;
  } catch (error) {
    failure = error;
    if (focusedStarted !== undefined) record.focusedAcceptanceMs = performance.now() - focusedStarted;
    else record.prepareMs = performance.now() - start;
  }
  finally {
    const disposal = performance.now();
    try { await cleanup(); } catch (error) { failure ??= error; record.passed = false; }
    record.cleanupMs = performance.now() - disposal;
  }
  validateRun(record);
  return { record: Object.freeze(record), ...(failure ? { failure } : {}) };
}

export function summarizeScaffoldRuns(runs) {
  if (!Array.isArray(runs) || runs.length < 12 || runs.length > 120) throw new Error('Provide at least three matched runs per mode for both workflows.');
  runs.forEach(validateRun);
  const workflows = ['plugin', 'admin-terms'].map((workflow) => {
    const selected = runs.filter((run) => run.workflow === workflow);
    if (selected.some((run) => run.requirementsHash !== selected[0]?.requirementsHash || run.environment !== selected[0]?.environment)) throw new Error('Matched workflow requirements and environment must agree.');
    const groups = Object.fromEntries(['manual', 'generated'].map((mode) => [mode, selected.filter((run) => run.mode === mode)]));
    const identities = (mode) => groups[mode].map(({ run }) => run).sort((a, b) => a - b);
    if (groups.manual.length < 3 || groups.generated.length < 3 || new Set(identities('manual')).size !== groups.manual.length
      || new Set(identities('generated')).size !== groups.generated.length || JSON.stringify(identities('manual')) !== JSON.stringify(identities('generated'))) throw new Error('Provide distinct matching run identities in both modes.');
    const summarize = (mode) => ({ mode, runs: groups[mode].length, passed: groups[mode].every(({ passed }) => passed),
      medianThroughFocusedAcceptanceMs: median(groups[mode].map((run) => run.prepareMs + run.focusedAcceptanceMs)),
      ...Object.fromEntries([...phases, ...counters].map((key) => [`median${key[0].toUpperCase()}${key.slice(1)}`, median(groups[mode].map((run) => run[key]))])) });
    const manual = summarize('manual');
    const generated = summarize('generated');
    const reductionPercent = manual.medianThroughFocusedAcceptanceMs > 0
      ? (manual.medianThroughFocusedAcceptanceMs - generated.medianThroughFocusedAcceptanceMs) / manual.medianThroughFocusedAcceptanceMs * 100 : null;
    return { workflow, manual, generated, commandRunbookReductionPercent: reductionPercent,
      commandRunbookTargetMet: manual.passed && generated.passed && reductionPercent !== null && reductionPercent >= 30,
      authoredTimeMeasured: false, developerSpeedGate: 'open: end-to-end authoring time is not measured by this command runbook' };
  });
  return Object.freeze({ workflows, targetPercent: 30, fullRegressionIncluded: false,
    limitation: 'Measures actual supplied command/runbook callbacks. It does not establish end-to-end authoring speed, browser/RLS acceptance or final resource/regression gates.' });
}

function validateRun(run) {
  if (!run || !['plugin', 'admin-terms'].includes(run.workflow) || !['manual', 'generated'].includes(run.mode)
    || !Number.isSafeInteger(run.run) || run.run < 1 || run.run > 100 || !/^[a-f0-9]{64}$/u.test(run.requirementsHash)
    || typeof run.environment !== 'string' || run.environment.length < 1 || run.environment.length > 160 || /[\r\n\0]/u.test(run.environment)
    || typeof run.passed !== 'boolean' || run.authoredTimeMeasured !== false) throw new TypeError('Benchmark identity is invalid.');
  for (const key of counters) if (!Number.isSafeInteger(run[key]) || run[key] < 0 || run[key] > 1_000_000) throw new TypeError(`Invalid benchmark counter: ${key}`);
  for (const key of phases) if (!Number.isFinite(run[key]) || run[key] < 0 || run[key] > 86_400_000) throw new TypeError(`Invalid benchmark duration: ${key}`);
}
function median(values) { const sorted = [...values].sort((a, b) => a - b); const middle = Math.floor(sorted.length / 2); return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2; }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, inputFlag, inputPath, outputFlag, outputPath, ...extra] = process.argv.slice(2);
  if (command !== 'report' || inputFlag !== '--input' || !inputPath || extra.length || outputFlag && (outputFlag !== '--output' || !outputPath)) throw new Error('Usage: scaffold-benchmark report --input <measured runs.json> [--output <new report.json>]');
  const stat = await lstat(inputPath);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 256 * 1024) throw new Error('Benchmark input must be a bounded regular file.');
  const raw = await readFile(inputPath, 'utf8');
  if (Buffer.byteLength(raw) > 256 * 1024) throw new Error('Benchmark input exceeds its bound.');
  const report = summarizeScaffoldRuns(JSON.parse(raw));
  const json = `${JSON.stringify(report, null, 2)}\n`;
  if (outputPath) await writeFile(outputPath, json, { flag: 'wx', mode: 0o600 });
  else process.stdout.write(json);
}
