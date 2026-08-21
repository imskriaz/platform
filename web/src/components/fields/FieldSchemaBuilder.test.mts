import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./FieldSchemaBuilder.tsx', import.meta.url), 'utf8');

test('provides the reusable nested Profile builder settings contract', () => {
  for (const label of ['General', 'Display', 'Input', 'Suggestions', 'Conditions']) {
    assert.match(source, new RegExp(`label: '${label}'`));
  }
  assert.match(source, /role="tablist"/);
  assert.match(source, /role="tabpanel"/);
  assert.match(source, /ArrowRight/);
  assert.match(source, /ArrowLeft/);
  assert.match(source, /Add nested group/);
  assert.match(source, /Auto-fill mapped fields/);
  assert.match(source, /Add audience rule/);
  assert.match(source, /Add action/);
});

test('keeps raw database access outside the builder contract', () => {
  assert.match(source, /Approved provider/);
  assert.match(source, /raw database access is never accepted here/);
  assert.doesNotMatch(source, /Select Table/);
});
