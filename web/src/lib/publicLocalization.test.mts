import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveBrowserLocale, resolvePathLocale } from './publicLocalization.ts';

const languages = [
  { language_key: 'english', name: 'English', summary: '', version: '1', host_api: 1, locale: 'en', flag_emoji: '🇬🇧', path_segment: 'en', allowed_scopes: [], dependencies: [], available: true, selected_scope: null, exact_state: 'active', effective_state: 'active', effective_source_scope: null, revision: '1', blockers: [] },
  { language_key: 'bangla', name: 'Bangla', summary: '', version: '1', host_api: 1, locale: 'bn-BD', flag_emoji: '🇧🇩', path_segment: 'bn', allowed_scopes: [], dependencies: [], available: true, selected_scope: null, exact_state: 'active', effective_state: 'active', effective_source_scope: null, revision: '1', blockers: [] },
] as const;

test('matches browser locales exactly, by language base, and normalizes POSIX underscores', () => {
  assert.equal(resolveBrowserLocale(languages, ['fr-FR', 'bn-BD']), 'bn-BD');
  assert.equal(resolveBrowserLocale(languages, ['bn_BD']), 'bn-BD');
  assert.equal(resolveBrowserLocale(languages, ['en-GB']), 'en');
  assert.equal(resolveBrowserLocale(languages, ['fr']), undefined);
});

test('explicit Language paths use active path segments and ignore unknown or partial matches', () => {
  assert.equal(resolvePathLocale(languages, '/bn/'), 'bn-BD');
  assert.equal(resolvePathLocale(languages, 'bn/story'), 'bn-BD');
  assert.equal(resolvePathLocale(languages, '/en/story'), 'en');
  for (const path of ['/', '/bn-other/', '/fr/', '/admin/bn', '/%62n/']) assert.equal(resolvePathLocale(languages, path), undefined);
  assert.equal(resolvePathLocale([], '/bn/'), undefined);
});
