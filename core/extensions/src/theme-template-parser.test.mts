import assert from 'node:assert/strict';
import test from 'node:test';
import { compileTextTemplateSource, renderTextTemplate, TEMPLATE_NODE_LIMIT, TEMPLATE_SOURCE_LIMIT } from './theme-template-parser.ts';

test('text reference policy permits only declared paths and literal lookup keys', () => {
  const references = { paths: ['form.name'], lookupHelpers: { field: new Set(['first-name']) } };
  compileTextTemplateSource('{{ form.name }} {{ field("first-name") }}', references);
  for (const source of ['{{ form.secret }}', '{{ field("missing") }}', '{{ field(form.name) }}', '{{ field("first-name", "other") }}', '{{ unknown("first-name") }}']) assert.throws(() => compileTextTemplateSource(source, references), TypeError);
  compileTextTemplateSource('{{ field("omitted") }}', { paths: [], lookupHelpers: { field: undefined } });
  assert.throws(() => compileTextTemplateSource('{{ hidden("key") }}', { paths: [], lookupHelpers: Object.create({ hidden: new Set(['key']) }) }), /lookup/u);
});

test('plain text uses the shared expression grammar without interpreting markup or email addresses', () => {
  const nodes = compileTextTemplateSource('<a>\nHello {{ person.name }} @example.test {{ field("first-name") }}');
  assert.equal(renderTextTemplate(nodes, { values: { 'person.name': 'Riaz {{ secret }}' }, helpers: { field: (key) => key === 'first-name' ? 'A < B' : null } }), '<a>\nHello Riaz {{ secret }} @example.test A < B');
  assert.equal(Object.isFrozen(nodes), true);
  assert.equal(nodes.every(Object.isFrozen), true);
  assert.equal(renderTextTemplate(compileTextTemplateSource(''), { values: {} }), '');
  assert.equal(renderTextTemplate(compileTextTemplateSource('{{ missing }}:{{ count }}:{{ accepted }}'), { values: { count: 0, accepted: false } }), ':0:false');
});

test('text compilation and rendering bound resources and reject executable expressions', () => {
  for (const source of ['{{ missing', '{{ process.exit() }} trailing {{', '{{ a + b }}', '{{ fn(a,,b) }}']) assert.throws(() => compileTextTemplateSource(source), TypeError);
  assert.throws(() => compileTextTemplateSource('a'.repeat(TEMPLATE_SOURCE_LIMIT + 1)), /source/u);
  assert.throws(() => compileTextTemplateSource('x{{ a }}'.repeat(TEMPLATE_NODE_LIMIT)), /nodes/u);
  const nodes = compileTextTemplateSource('{{ name }}');
  assert.equal(renderTextTemplate(nodes, { values: { name: '123' }, maximumOutputLength: 3 }), '123');
  assert.throws(() => renderTextTemplate(nodes, { values: { name: '1234' }, maximumOutputLength: 3 }), /too large/u);
  for (const maximumOutputLength of [0, -1, 1.5, Number.NaN, TEMPLATE_SOURCE_LIMIT + 1]) assert.throws(() => renderTextTemplate(nodes, { values: {}, maximumOutputLength }), TypeError);
  assert.throws(() => renderTextTemplate(compileTextTemplateSource('{{ unknown() }}'), { values: {} }), /not registered/u);
  assert.throws(() => renderTextTemplate(compileTextTemplateSource('{{ helper() }}'), { values: {}, helpers: { helper: () => ({}) as never } }), /primitives/u);
  assert.throws(() => renderTextTemplate(nodes, { values: { name: Number.POSITIVE_INFINITY } }), /finite/u);
});

test('text rendering never traverses inherited paths or inherited helper registrations', () => {
  const values = Object.create({ constructor: 'private', 'person.name': 'private' });
  assert.equal(renderTextTemplate(compileTextTemplateSource('{{ constructor }}{{ person.name }}'), { values }), '');
  assert.throws(() => renderTextTemplate(compileTextTemplateSource('{{ hidden() }}'), { values: {}, helpers: Object.create({ hidden: () => 'private' }) }), /not registered/u);
  assert.equal(renderTextTemplate(compileTextTemplateSource('{{ literal(true, false, null, 12) }}'), { values: {}, helpers: { literal: (...args) => args.map(String).join('|') } }), 'true|false|null|12');
});
