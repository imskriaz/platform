import assert from 'node:assert/strict';
import test from 'node:test';
import { fieldSubmissionSchemaIssues, flattenFields, validateFieldSchemaDefinition } from '@platform/field';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import { formStarterTemplate, listFormStarterTemplates, formStarterTemplateKeys } from './starter-templates.ts';
import { createFormInput } from './validation.ts';
import { InvalidFormInputError } from './errors.ts';
import { formCreationFingerprint } from './creation-commands.ts';
import { createHash } from 'node:crypto';

test('each versioned starter is independently mutable, valid and publishable', () => {
  const listed = listFormStarterTemplates();
  assert.deepEqual(listed.items.map((template) => template.key), formStarterTemplateKeys);
  for (const item of listed.items) {
    const template = formStarterTemplate(item.key);
    const schema = validateFieldSchemaDefinition({ context_key: 'form', schema_key: 'starter', revision: 'A'.repeat(43), groups: template.groups }, { contextKey: 'form' });
    assert.deepEqual(fieldSubmissionSchemaIssues(schema), []);
    assert.equal(flattenFields(schema.groups).length, item.field_count);
    assert.equal(template.description, item.description);
    template.groups[0]!.fields[0]!.general.label = 'Edited';
    assert.notEqual(formStarterTemplate(item.key).groups[0]!.fields[0]!.general.label, 'Edited');
  }
  Object.assign(listed.items[0]!, { label: 'Edited' });
  assert.notEqual(listFormStarterTemplates().items[0]!.label, 'Edited');
});

test('starter selection is strict and participates in collision-free creation identity', () => {
  const command_key = createFormCreationCommandKey();
  assert.equal(formCreationFingerprint('create', 'Example'), createHash('sha256').update('create:Example', 'utf8').digest('hex'));
  for (const template_key of formStarterTemplateKeys) {
    assert.deepEqual(createFormInput({ name: ' Example ', command_key, template_key }), { name: 'Example', command_key, template_key });
    const fingerprint = formCreationFingerprint('create', 'Example', template_key);
    assert.notEqual(fingerprint, formCreationFingerprint('create', 'Example'));
    assert.notEqual(fingerprint, formCreationFingerprint('create', JSON.stringify(['Example', template_key])));
  }
  assert.notEqual(formCreationFingerprint('create', 'Example', 'contact-v1'), formCreationFingerprint('create', 'Example', 'feedback-v1'));
  for (const template_key of [null, '', 'contact', 'contact-v2', {}, ['contact-v1']]) assert.throws(() => createFormInput({ name: 'Example', command_key, template_key }), InvalidFormInputError);
});
