import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./EmbeddedForm.tsx', import.meta.url), 'utf8');

test('uses the canonical SchemaForm and retry-safe authenticated submission flow', () => {
  assert.match(source, /<SchemaForm/);
  assert.match(source, /crypto\.randomUUID\(\)/);
  assert.match(source, /fingerprint/);
  assert.match(source, /Sign in to complete this form/);
  assert.match(source, /encodeURIComponent\(returnTo\)/);
  assert.match(source, /Your answers are still here/);
  assert.match(source, /confirmation\.type/);
  assert.match(source, /window\.location\.assign/);
  assert.match(source, /confirmation\.page/);
});

test('renders quiet success without exposing replay or provider details', () => {
  assert.match(source, /Response received/);
  assert.doesNotMatch(source, /\{\s*(?:result|receipt)\.(?:replayed|submission_key)\s*\}/);
  assert.match(source, /confirmation=\{result\.confirmation\}/);
  assert.doesNotMatch(source, /submittedConfirmation|resolveFormConfirmation/);
});
