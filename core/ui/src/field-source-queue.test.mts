import assert from 'node:assert/strict';
import test from 'node:test';
import { fieldSourceLimits, type FieldSourceQueryInput, type FieldSourceQueryResult } from '@platform/field';
import { createFieldSourceQueue } from './field-source-queue.ts';

test('source queue bounds active/pending work and cancellation never recycles unsettled capacity', async () => {
  const work: { resolve: (result: FieldSourceQueryResult) => void }[] = [];
  const queue = createFieldSourceQueue(async () => new Promise((resolve) => work.push({ resolve })));
  const input: FieldSourceQueryInput = { revision: 'a'.repeat(43), field_key: 'field', purpose: 'options' };
  const controllers = Array.from({ length: fieldSourceLimits.concurrency + fieldSourceLimits.pending }, () => new AbortController());
  const pending = controllers.map((controller) => queue(input, controller.signal).catch(() => undefined));
  await Promise.resolve(); await Promise.resolve();
  assert.equal(work.length, fieldSourceLimits.concurrency);
  await assert.rejects(queue(input, new AbortController().signal), /queue is full/u);
  controllers[0]!.abort(); controllers[fieldSourceLimits.concurrency]!.abort();
  await Promise.resolve(); assert.equal(work.length, fieldSourceLimits.concurrency);
  const result = { revision: input.revision, records: [], choices: [], values: {} };
  work[0]!.resolve(result);
  for (let i = 0; i < 8; i++) await Promise.resolve();
  assert.equal(work.length, fieldSourceLimits.concurrency + 1);
  controllers.forEach((controller) => controller.abort());
  work.forEach((item) => item.resolve(result));
  await Promise.all(pending);
});
