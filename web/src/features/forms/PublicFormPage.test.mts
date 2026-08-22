import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./PublicFormPage.tsx', import.meta.url), 'utf8');

test('uses the canonical SchemaForm and retry-safe authenticated submission flow', () => {
  assert.match(source, /<SchemaForm/);
  assert.match(source, /crypto\.randomUUID\(\)/);
  assert.match(source, /fingerprint/);
  assert.match(source, /<LoginRedirect next=\{`\/forms\/\$\{formSlug\}`\}/);
  assert.match(source, /Your answers are still here/);
});

test('renders quiet success without exposing replay or provider details', () => {
  assert.match(source, /Response received/);
  assert.doesNotMatch(source, /replayed/);
  assert.doesNotMatch(source, /submission_key/);
});
