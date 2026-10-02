import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./ContentWorkspace.tsx', import.meta.url);

test('uses the permalink flow directly beneath the content title', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /function ContentPermalinkEditor/);
  assert.match(source, /__\('Permalink'\)/);
  assert.match(source, /content-slug/);
  assert.match(source, /onEdit/);
  assert.match(source, /onSave/);
  assert.match(source, /onCancel/);
  assert.match(source, /event\.key === 'Escape'/);
  assert.match(source, /className="h-7 min-w-48 flex-1/u);
  assert.match(source, /className="h-7 rounded-none px-2" onClick=\{onEdit\}/u);
  assert.match(source, /<RichContentEditor value=\{draft\.body_markdown\}/);
  assert.match(source, /<BlockEditorPanel ref=\{blockEditorRef\}/);
  assert.match(source, /resolvedContentType === 'page'/);
  assert.match(source, /await blockEditorRef\.current\?\.save\(\)/);
  assert.match(source, /dirty \|\| blockDirty/u);
  assert.match(source, /<PostCategoriesPanel locale=\{draft\.locale\} value=\{draft\.category_term_ids\}/);
  assert.match(source, /<PostTagsPanel locale=\{draft\.locale\} value=\{draft\.tag_term_ids\}/);
  assert.match(source, /expected_category_term_ids/);
  assert.match(source, /expected_tag_term_ids/);
  assert.doesNotMatch(source, /id: 'address'/);
  assert.doesNotMatch(source, />← \{label\}s</);
  assert.match(source, /href=\{`\$\{listPath\}\/new\$\{listQuery\}`\}>\{__\('Add New'\)\}/);
});

test('protects unsaved work and confirms only permanent content deletion', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /navigationDirty\.current = dirty \|\| blockDirty \|\| pending/u);
  assert.match(source, /useUnsavedChanges\(\(\) => navigationDirty\.current/u);
  assert.match(source, /__\(pending \? 'Deleting…' : 'Delete permanently'\)/u);
  assert.match(source, /__\('will be removed and cannot be restored\.'\)/u);
  assert.match(source, /__\('This translation and its blocks will be deleted\. The primary-language fallback will be restored\.'\)/u);
  assert.match(source, /onTrash=\{\(\) => save\('archived'\)\}/);
});

test('drives post list columns and parent editing from the registered post type', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /useAdminPostTypes\(\)/);
  assert.match(source, /contentListFeatures\(definition\)/);
  assert.match(source, /features\.author/);
  assert.match(source, /features\.categories/);
  assert.match(source, /features\.tags/);
  assert.match(source, /features\.comments/);
  assert.match(source, /arrangeContentHierarchy\(list\.data\?\.items \?\? \[\], features\.hierarchical\)/);
  assert.match(source, /features\.hierarchical/);
  assert.match(source, /editorFeatures\.excerpt/);
  assert.match(source, /editorFeatures\.hierarchical && editorFeatures\.pageAttributes/);
  assert.match(source, /parent_candidates/);
  assert.match(source, /parent_post_id: draft\.parent_post_id/);
  assert.match(source, /menu_order: draft\.menu_order/);
  assert.match(source, /id="content-menu-order"/);
  assert.match(source, /aria-controls="publish-language-settings"/u);
  assert.match(source, /__\(editing \? 'OK' : 'Edit'\)/u);
  assert.match(source, /function PublishLanguage\(/u);
  assert.match(source, /id: 'sites', title: __\('Sites'\)/u);
  assert.match(source, /function DistributionSitesPanel\(/u);
  assert.doesNotMatch(source, /function PublishLanguageAndSites\(/u);
  assert.match(source, /item\.author_display_name/);
  assert.match(source, /item\.category_terms/);
  assert.match(source, /item\.tag_terms/);
  assert.match(source, /item\.comment_count/);
  assert.match(source, /contentListPreferenceKey\(contentType\)/);
  assert.match(source, /parseContentListPreferences\(stored\)/);
  assert.match(source, /serializeContentListPreferences\(pageSize, hiddenColumns\)/);
  assert.match(source, /locale: requestedLanguage \|\| undefined/u);
  const listCall = source.match(/const list = useAdminPosts\(([\s\S]*?)\n {2}\);/u)?.[1];
  assert.ok(listCall);
  assert.doesNotMatch(listCall.replace(/\/\/[^\n]*/gu, ''), /enabled:/u);
  assert.match(source, /useAdminLanguageSelection/u);
  assert.match(source, /primaryLocale: siteSettings\.data\?\.primary_locale \?\? null/u);
  assert.match(source, /selectedLanguage\?\.locale \?\? editorOptions\.data\.primary_locale/u);
  assert.match(source, /key === 'locale' \? \{\s*translation_post_id: null, parent_post_id: null, category_term_ids: \[\], tag_term_ids: \[\]/u);
  assert.match(source, /newPostTranslation\(fallbackSource, requestedLocale\)/u);
  assert.doesNotMatch(source, /listParameters\.set\('language'/u);
  assert.doesNotMatch(source, /key: 'address'/);
});


test('all creation entry points use durable recovery and retain later edits after partial success', async () => {
  const source = await readFile(sourceURL, 'utf8');
  assert.equal((source.match(/beginPostCreation\(mutationScope, desiredCreation, window\.sessionStorage\)/gu) ?? []).length, 2);
  assert.equal((source.match(/create\.mutateAsync\(command\)/gu) ?? []).length, 2);
  assert.doesNotMatch(source, /create\.mutateAsync\(\{/u);
  assert.match(source, /pendingPostCreation\(scope, window\.sessionStorage\)/u);
  assert.match(source, /setProvisionalItem\(\{ scope: mutationScope, post: confirmedDraft, baselineRevision: detail\.data\?\.revision \}\)/u);
  const editorCreation = source.slice(source.indexOf('async function createEditorDraft('), source.indexOf('function createDraftForFeaturedMedia('));
  assert.match(editorCreation, /confirmedDraft = created;/u);
  assert.match(editorCreation, /setProvisionalItem\(\{ scope: mutationScope, post: confirmedDraft, baselineRevision: detail\.data\?\.revision \}\)/u);
  assert.match(editorCreation, /setBaseRevision\(confirmedDraft\.revision\)/u);
  assert.match(source, /confirmedDraft = await update\.mutateAsync/u);
  assert.match(source, /discardPostCreation\(scope, window\.sessionStorage\)/u);
  assert.match(source, /environment\.data\?\.user\.id/u);
  assert.match(source, /A previous save may already exist/u);
});
