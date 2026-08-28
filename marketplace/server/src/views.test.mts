import test from 'node:test';
import assert from 'node:assert/strict';
import {
  renderLanguageDetails,
  renderLanguageDirectory,
  renderPluginDetails,
  renderPluginDirectory,
  renderThemeDetails,
  renderThemeDirectory,
} from './views.ts';

const base = { id: '1', slug: 'sample', owner_user_id: '2', owner_name: 'Publisher', name: 'Sample', summary: 'A reviewed extension.', description: '', locale: 'en', flag_emoji: '🇬🇧', status: 'published' as const, stable_version: '1.0.0', beta_version: '1.1.0-beta.1', updated_at: new Date(0).toISOString() };
test('marketplace directories present independent extension labels', () => {
  assert.match(renderPluginDirectory({ items: [{ ...base, plugin_key: 'sample-plugin' }], page: { limit: 20, offset: 0, total: 1 } }, new URL('https://market.example/marketplace/plugins')), /href="\/marketplace\/plugins\/sample"/u);
  assert.match(renderThemeDirectory({ items: [{ ...base, theme_key: 'sample-theme' }], page: { limit: 20, offset: 0, total: 1 } }, new URL('https://market.example/marketplace/themes')), /href="\/marketplace\/themes\/sample"/u);
  assert.match(renderLanguageDirectory({ items: [{ ...base, language_key: 'sample-language' }], page: { limit: 20, offset: 0, total: 1 } }, new URL('https://market.example/marketplace/languages')), /href="\/marketplace\/languages\/sample"/u);
});

test('marketplace details download from their independent API resources', () => {
  assert.match(renderPluginDetails({ ...base, plugin_key: 'sample-plugin' }), /href="\/api\/v1\/marketplace\/plugins\/sample\/download"/u);
  assert.match(renderThemeDetails({ ...base, theme_key: 'sample-theme' }), /href="\/api\/v1\/marketplace\/themes\/sample\/download"/u);
  assert.match(renderLanguageDetails({ ...base, language_key: 'sample-language' }), /href="\/api\/v1\/marketplace\/languages\/sample\/download"/u);
});
