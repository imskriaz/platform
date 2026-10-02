import assert from 'node:assert/strict';
import test from 'node:test';
import { ownerTranslator } from './owner-localization.tsx';

test('owner labels use only their declared domain and missing translations retain original text', () => {
  const catalog = { locale: 'bn', text_domain: 'text-tools', plural_forms: 'nplurals=2; plural=(n != 1);', messages: { Analyze: ['বিশ্লেষণ'] } };
  assert.equal(ownerTranslator('text-tools', catalog)('Analyze'), 'বিশ্লেষণ');
  assert.equal(ownerTranslator('text-tools', catalog)('Missing'), 'Missing');
  assert.equal(ownerTranslator('other-owner', catalog)('Analyze'), 'Analyze');
  assert.equal(ownerTranslator('text-tools')('Analyze'), 'Analyze');
});
