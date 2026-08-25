import assert from 'node:assert/strict';
import test from 'node:test';
import { adminLanguageHref, selectedAdminLanguage } from './adminLanguageContext.ts';

const languages = [
  { package_key: 'language-bangla', name: 'Bangla', locale: 'bn', path_segment: 'bn' },
  { package_key: 'language-english', name: 'English', locale: 'en', path_segment: 'en' },
];

test('uses only an active requested language without implying a default context', () => {
  assert.equal(selectedAdminLanguage(languages, 'en')?.name, 'English');
  assert.equal(selectedAdminLanguage(languages, 'fr'), undefined);
  assert.equal(selectedAdminLanguage(languages, null), undefined);
  assert.equal(selectedAdminLanguage([], 'en'), undefined);
});

test('updates the language context without dropping existing filters', () => {
  assert.equal(
    adminLanguageHref('/admin/posts', 'status=draft&language=en', 'bn'),
    '/admin/posts?status=draft&language=bn',
  );
});
