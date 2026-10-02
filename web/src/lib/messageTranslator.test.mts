import assert from 'node:assert/strict';
import test from 'node:test';
import { messageTranslator } from './messageTranslator.ts';

const translate = messageTranslator({
  locale: 'bn',
  text_domain: 'platform',
  plural_forms: 'nplurals=2; plural=(n != 1);',
  messages: {
    Hello: ['হ্যালো'],
    'button\u0004Save': ['সংরক্ষণ'],
    'One item\0{count} items': ['একটি আইটেম', '{count}টি আইটেম'],
  },
});

test('translates singular and contextual Gettext messages', () => {
  assert.equal(translate('Hello'), 'হ্যালো');
  assert.equal(translate('Save', undefined, { context: 'button' }), 'সংরক্ষণ');
  assert.equal(translate('Missing'), 'Missing');
});

test('selects and interpolates the catalog plural form without evaluating code', () => {
  assert.equal(translate('One item', undefined, { count: 1, plural: '{count} items' }), 'একটি আইটেম');
  assert.equal(translate('One item', undefined, { count: 3, plural: '{count} items' }), '3টি আইটেম');
  const malformed = messageTranslator({ locale: 'bn', text_domain: 'platform', plural_forms: 'process.exit(1)', messages: {} });
  assert.equal(malformed('One item', undefined, { count: 2, plural: '{count} items' }), '2 items');
});
