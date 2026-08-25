import assert from 'node:assert/strict';
import test from 'node:test';
import { automaticPlural, memberTypeIsValid, normalizedKey } from './model.ts';

test('normalizes immutable Member Type keys consistently', () => {
  assert.equal(normalizedKey('  Alumni Plus / 2026 '), 'alumni_plus_2026');
  assert.equal(normalizedKey('___Mentor___'), 'mentor');
});

test('validates singular and plural Member Type labels', () => {
  assert.equal(memberTypeIsValid({
    key: 'alumni',
    name: 'Alumnus',
    pluralName: '',
    description: '',
    status: 'active',
    isDefault: false,
    selfSelectable: false,
    directoryVisibility: 'visible',
    directoryFilterable: true,
    sortOrder: 0,
    existing: false,
  }), false);
});

test('generates complete automatic plurals without dropping the name', () => {
  assert.equal(automaticPlural('Alumnus'), 'Alumni');
  assert.equal(automaticPlural('Category'), 'Categories');
  assert.equal(automaticPlural('Class'), 'Classes');
});
