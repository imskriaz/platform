import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { confirmedPost, newPostTranslation, primaryPostFallback } from './contentTranslation.ts';

test('missing Post languages fall back only to the primary member of the same translation group', () => {
  const primary = { id: '12', locale: 'en' };
  const translated = { id: '13', locale: 'bn', translations: [{ post_id: '12', locale: 'en' }] };
  assert.equal(primaryPostFallback(translated, 'en', primary), primary);
  assert.equal(primaryPostFallback(translated, 'en', { id: '99', locale: 'en' }), undefined);
  assert.equal(primaryPostFallback(translated, 'en', { id: '12', locale: 'fr' }), undefined);
  assert.equal(primaryPostFallback(translated, 'en', undefined), undefined);
  assert.equal(primaryPostFallback({ ...translated, translations: [] }, 'en', primary), undefined);
  assert.equal(primaryPostFallback(translated, undefined, primary), undefined);
  const direct = { ...primary, translations: [] };
  assert.equal(primaryPostFallback(direct, 'en', undefined), direct);
  assert.equal(primaryPostFallback(undefined, 'en', primary), undefined);
});

test('opaque Post mutation receipts lead only the exact pre-mutation detail', () => {
  const revision = (value: string) => createHash('sha256').update(value).digest('base64url');
  const detail = { id: '12', revision: revision('before') };
  const receipt = { id: '12', revision: revision('committed') };
  const newer = { id: '12', revision: revision('later server edit') };
  assert.equal(confirmedPost(detail, receipt, detail.revision), receipt);
  assert.equal(confirmedPost(receipt, detail, detail.revision), receipt);
  assert.equal(confirmedPost(newer, receipt, detail.revision), newer);
  assert.equal(confirmedPost(detail, receipt), detail);
  assert.equal(confirmedPost(receipt, { ...receipt }), receipt);
  assert.equal(confirmedPost(undefined, receipt), receipt);
  assert.equal(confirmedPost(detail, undefined), detail);
  const translation = { id: '13', revision: revision('confirmed translation') };
  assert.equal(confirmedPost(detail, translation), detail);
  assert.equal(confirmedPost(detail, translation, detail.revision), translation);
  assert.equal(confirmedPost(newer, translation, detail.revision), translation);
  assert.equal(confirmedPost(undefined, undefined), undefined);
});

test('explicit Post translation authoring preserves the linked identity without copying primary-language content or publishing it', () => {
  const source = { id: '12', title: 'Primary title', body_markdown: 'Primary body' };
  const translation = newPostTranslation(source, 'bn');
  assert.equal(translation.translation_post_id, source.id);
  assert.equal(translation.locale, 'bn'); assert.equal(translation.status, 'draft');
  assert.equal(translation.title, ''); assert.equal(translation.body_markdown, '');
  assert.equal(translation.published_at, null); assert.deepEqual(translation.distribution_site_ids, []);
  assert.equal(source.title, 'Primary title'); assert.equal(source.body_markdown, 'Primary body');
  translation.category_term_ids.push('1');
  assert.deepEqual(newPostTranslation(source, 'en').category_term_ids, []);
});

test('taxonomy fallback editing creates a linked locale translation', async () => {
  const source = await readFile(new URL('./TaxonomyWorkspace.tsx', import.meta.url), 'utf8');
  assert.match(source, /translationTermID: term\.translation_missing \? term\.id : null/u);
  assert.match(source, /translation_term_id: draft\.translationTermID/u);
  assert.match(source, /Primary-language fallback; save to create this translation/u);
});
