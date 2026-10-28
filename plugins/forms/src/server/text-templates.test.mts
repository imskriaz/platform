import assert from 'node:assert/strict';
import test from 'node:test';
import { compileFormText, renderFormText } from './text-templates.ts';

const fields = new Set(['name', 'first-name', 'tags', 'empty']);
test('Forms merge tags use a closed vocabulary and reject missing or dynamic field references', () => {
  compileFormText('{{ form.name }} {{ form.id }} {{ field("first-name") }}', fields);
  for (const source of ['{{ form.secret }}', '{{ constructor }}', '{{ field(name) }}', '{{ field("removed") }}', '{{ field("name", "tags") }}', '{{ eval("name") }}', '{{ field }}']) assert.throws(() => compileFormText(source, fields), TypeError);
});

test('Forms renders primitive, collection, missing and literal values without recursive interpolation', () => {
  assert.equal(renderFormText('{{ form.id }} {{ form.name }} {{ field("name") }} {{ field("tags") }} {{ field("empty") }}', { id: '7', name: 'Survey' }, fields, { name: '{{ form.secret }}', tags: [0, false, null, 'B'] }, 4_000), '7 Survey {{ form.secret }} 0, false, B ');
  assert.throws(() => renderFormText('{{ field("name") }}', { id: '7', name: 'Survey' }, fields, { name: 'a'.repeat(241) }, 240), /too large/u);
});
