import assert from 'node:assert/strict';
import test from 'node:test';
import { measureScaffoldWorkflow, summarizeScaffoldRuns } from './scaffold-benchmark.mjs';

function run(workflow, mode, id) {
  return { workflow, mode, run: id, requirementsHash: 'a'.repeat(64), environment: 'isolated fixture', authoredTimeMeasured: false,
    passed: true, prepareMs: mode === 'manual' ? 100 : 30, focusedAcceptanceMs: 20, cleanupMs: 5, environmentMs: 10,
    manualFiles: mode === 'manual' ? 4 : 0, registrationEdits: 0, infrastructureLines: mode === 'manual' ? 40 : 0, failedSetupAttempts: 0, docsLookups: 0 };
}
function runs() { return ['plugin', 'admin-terms'].flatMap((workflow) => ['manual', 'generated'].flatMap((mode) => [1, 2, 3].map((id) => run(workflow, mode, id)))); }

test('matched command reports separate test/setup/cleanup and leave authored speed acceptance open', () => {
  const report = summarizeScaffoldRuns(runs());
  for (const workflow of report.workflows) {
    assert.equal(workflow.manual.medianThroughFocusedAcceptanceMs, 120);
    assert.equal(workflow.generated.medianThroughFocusedAcceptanceMs, 50);
    assert.equal(workflow.commandRunbookTargetMet, true);
    assert.equal(workflow.authoredTimeMeasured, false);
    assert.match(workflow.developerSpeedGate, /^open: end-to-end authoring time/u);
  }
});

test('mismatched requirements, missing runs, duplicated identities and malformed counters cannot close the gate', () => {
  assert.throws(() => summarizeScaffoldRuns(runs().slice(1)), /matched/u);
  const changed = runs(); changed[0].requirementsHash = 'b'.repeat(64);
  assert.throws(() => summarizeScaffoldRuns(changed), /agree/u);
  const duplicate = runs(); duplicate[1].run = duplicate[0].run;
  assert.throws(() => summarizeScaffoldRuns(duplicate), /identities/u);
  const invalid = runs(); invalid[0].manualFiles = -1;
  assert.throws(() => summarizeScaffoldRuns(invalid), TypeError);
  const failed = runs(); failed[0].passed = false;
  assert.equal(summarizeScaffoldRuns(failed).workflows[0].commandRunbookTargetMet, false);
});

test('measurement executes real callbacks and cleanup after acceptance failure without persisting raw errors', async () => {
  const events = [];
  const measured = await measureScaffoldWorkflow({ workflow: 'plugin', mode: 'generated', run: 1, requirementsHash: 'a'.repeat(64), environment: 'isolated fixture',
    prepare: async () => { events.push('prepare'); return { manualFiles: 0 }; },
    focusedAcceptance: async () => { events.push('acceptance'); throw new Error('controlled fixture failure'); },
    cleanup: async () => { events.push('cleanup'); } });
  assert.deepEqual(events, ['prepare', 'acceptance', 'cleanup']);
  assert.equal(measured.record.passed, false);
  assert.equal(measured.failure.message, 'controlled fixture failure');
  assert.equal(measured.record.error, undefined);
});
