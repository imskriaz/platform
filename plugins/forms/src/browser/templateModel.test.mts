import assert from 'node:assert/strict';
import test from 'node:test';
import { compileFormTextTemplate, renderFormTextTemplate } from './templateModel.ts';

const fields = new Set(['name', 'tags']);
const form = { id: '7', name: 'Survey' };

test('allows only form metadata and literal existing schema references for authoring', () => {
  compileFormTextTemplate('{{ form.name }} {{ form.id }} {{ field("name") }}', fields);
  for (const source of ['{{ form.secret }}', '{{ constructor }}', '{{ field(name) }}', '{{ field("removed") }}', '{{ field("name", "tags") }}', '{{ eval("name") }}', '{{ field }}', '{{ field("name") ']) assert.throws(() => compileFormTextTemplate(source, fields));
});

test('renders literal text, arrays, primitive answers and omitted private fields safely', () => {
  assert.equal(renderFormTextTemplate('<b>{{ form.name }}</b> {{ form.id }} {{ field("name") }} {{ field("tags") }} {{ field("private") }}', form, { name: '{{ form.secret }}', tags: [0, false, null, 'B'] }, 4_000), '<b>Survey</b> 7 {{ form.secret }} 0, false, B ');
  assert.equal(renderFormTextTemplate('{{ field("constructor") }}', form, {}, 4_000), '');
  assert.throws(() => renderFormTextTemplate('{{ field("name") }}', form, { name: 'x'.repeat(4_001) }, 4_000), /too large/u);
});

test('joins repeated answers deterministically rather than by object insertion order', () => {
  const values = { 'name::occurrence::b': ['Second', 'Third'], 'name::occurrence::a': 'First', 'other::occurrence::a': 'Omitted' };
  assert.equal(renderFormTextTemplate('{{ field("name") }}', form, values, 4_000), 'First, Second, Third');
});
