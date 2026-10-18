import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { load } from 'js-yaml';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const document = load(await readFile(new URL('../openapi/openapi.yaml', import.meta.url), 'utf8'));

test('field visibility uses the canonical durable audience concepts', () => {
  const visibilityRule = document?.components?.schemas?.ProfileFieldVisibilityRule;
  assert.deepEqual(visibilityRule?.properties?.audience?.enum, [
    'role',
    'member_type',
    'user_membership',
  ]);
});

test('submission answer labels are required bounded authored data with an empty legacy fallback', () => {
  const ajv = new Ajv2020({ strict: false });
  addFormats(ajv);
  const validate = ajv.compile({ $ref: '#/components/schemas/FormSubmissionAnswer', components: document.components });
  const answer = { field_key: 'answer_390', field_label: 'Acceptance answer', occurrence_path: [], value_kind: 'text', value: 'match-390' };
  for (const field_label of ['Acceptance answer', '<script>Authored text</script>', '', '  ', 'অ'.repeat(160)]) {
    assert.equal(validate({ ...answer, field_label }), true, JSON.stringify(validate.errors));
  }
  const { field_label: _label, ...missing } = answer;
  for (const value of [missing, { ...answer, field_label: null }, { ...answer, field_label: 7 }, { ...answer, field_label: 'অ'.repeat(161) }, { ...answer, historical_label: 'Unowned snapshot' }]) {
    assert.equal(validate(value), false);
  }
});
