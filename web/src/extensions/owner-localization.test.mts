import assert from 'node:assert/strict';
import test from 'node:test';
import { ownerTranslator } from './owner-localization.tsx';

test('owner labels use only their declared domain and missing translations retain original text', () => {
  const catalog = { locale: 'bn', text_domain: 'text-analysis', plural_forms: 'nplurals=2; plural=(n != 1);', messages: { Analyze: ['বিশ্লেষণ'] } };
  assert.equal(ownerTranslator('text-analysis', catalog)('Analyze'), 'বিশ্লেষণ');
  assert.equal(ownerTranslator('text-analysis', catalog)('Missing'), 'Missing');
  assert.equal(ownerTranslator('other-owner', catalog)('Analyze'), 'Analyze');
  assert.equal(ownerTranslator('text-analysis')('Analyze'), 'Analyze');
});
