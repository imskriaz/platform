import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { load } from 'js-yaml';

const document = load(await readFile(new URL('../openapi/openapi.yaml', import.meta.url), 'utf8'));

test('field visibility uses the canonical durable audience concepts', () => {
  const visibilityRule = document?.components?.schemas?.ProfileFieldVisibilityRule;
  assert.deepEqual(visibilityRule?.properties?.audience?.enum, [
    'role',
    'member_type',
    'user_membership',
  ]);
});
