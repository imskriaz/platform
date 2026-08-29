import assert from 'node:assert/strict';
import test from 'node:test';
import { AdmissionCancelledError, AdmissionController, AdmissionDrainingError, AdmissionLimitError } from './admission.ts';

test('bounds active work and releases capacity idempotently', () => {
  const controller = new AdmissionController(1);
  const lease = controller.admit();
  assert.equal(controller.snapshot().active, 1);
  assert.throws(() => controller.admit(), AdmissionLimitError);
  lease.release();
  lease.release();
  assert.equal(controller.snapshot().active, 0);
  controller.admit().release();
});

test('propagates caller cancellation and rejects already-aborted requests', () => {
  const caller = new AbortController();
  const controller = new AdmissionController(2);
  const lease = controller.admit(caller.signal);
  caller.abort('cancelled');
  assert.equal(lease.signal.aborted, true);
  lease.release();
  const alreadyAborted = new AbortController();
  alreadyAborted.abort();
  assert.throws(() => controller.admit(alreadyAborted.signal), AdmissionCancelledError);
});

test('drain aborts active work, waits for release, and blocks new admissions', async () => {
  const controller = new AdmissionController(2);
  const first = controller.admit();
  const draining = controller.drain(100);
  assert.equal(first.signal.aborted, true);
  assert.throws(() => controller.admit(), AdmissionDrainingError);
  first.release();
  const result = await draining;
  assert.equal(result.drained, true);
  assert.equal(result.active, 0);
  assert.equal(result.draining, true);
});

