import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  adminLanguageStorageKey,
  readRememberedAdminLanguage,
  rememberAdminLanguage,
  selectedAdminLanguage,
} from './adminLanguageContext.ts';

const languages = [
  { language_key: 'language-bangla', name: 'Bangla', locale: 'bn', flag_emoji: '🇧🇩', path_segment: 'bn' },
  { language_key: 'language-english', name: 'English', locale: 'en', flag_emoji: '🇬🇧', path_segment: 'en' },
];

test('uses a remembered choice, primary language, then the first active language', () => {
  assert.equal(selectedAdminLanguage(languages, 'bn', 'en')?.name, 'Bangla');
  assert.equal(selectedAdminLanguage(languages, 'fr', 'en')?.name, 'English');
  assert.equal(selectedAdminLanguage(languages, null, 'fr')?.name, 'Bangla');
  assert.equal(selectedAdminLanguage([], 'bn', 'en'), undefined);
});

test('remembers one language independently for each Site', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
  rememberAdminLanguage(storage, '12', 'bn');
  rememberAdminLanguage(storage, '18', 'en');

  assert.equal(adminLanguageStorageKey('12'), 'alumnicommons.adminLanguage.12');
  assert.equal(readRememberedAdminLanguage(storage, '12'), 'bn');
  assert.equal(readRememberedAdminLanguage(storage, '18'), 'en');
});

test('does not persist the primary fallback before browser storage is ready', async () => {
  const source = await readFile(new URL('./adminLanguageContext.ts', import.meta.url), 'utf8');
  assert.match(source, /const \[storageReady, setStorageReady\] = useState\(false\)/u);
  assert.match(source, /if \(!storageReady \|\| !language \|\| !siteID/u);
});
