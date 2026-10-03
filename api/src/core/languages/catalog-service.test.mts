import assert from 'node:assert/strict';
import test from 'node:test';
import { LanguageCatalogService, LanguageCatalogInputError, LanguageCatalogNotFoundError } from './catalog-service.ts';
import { DEFAULT_LANGUAGE_TEXT_DOMAIN } from '@platform/extensions';
import type { TenantContext } from '../tenancy/resolver.ts';

const tenant = { network_id: '1', site_id: '2' } as TenantContext;

test('catalog reads use the active Site Language and explicit owner domain', async () => {
  const calls: string[] = [];
  const service = new LanguageCatalogService({ async list(received) { assert.equal(received, tenant); return [{ language_key: 'bangla', name: 'Bangla', locale: 'bn', flag_emoji: '🇧🇩', path_segment: 'bd' }]; } }, {
    async catalog(locale, domain) { calls.push(`${locale}:${domain}`); return { locale, text_domain: domain!, plural_forms: 'nplurals=2; plural=(n != 1);', messages: {} }; },
  });
  assert.equal((await service.get(tenant, 'bn', 'text-analysis')).text_domain, 'text-analysis');
  assert.equal((await service.get(tenant, 'bn')).text_domain, DEFAULT_LANGUAGE_TEXT_DOMAIN);
  assert.deepEqual(calls, ['bn:text-analysis', `bn:${DEFAULT_LANGUAGE_TEXT_DOMAIN}`]);
  await assert.rejects(service.get(tenant, 'en', 'text-analysis'), LanguageCatalogNotFoundError);
  assert.equal(calls.length, 2);
});

test('malformed and missing domains fail closed without another catalog fallback', async () => {
  let languageReads = 0;
  const service = new LanguageCatalogService({ async list() { languageReads++; return [{ language_key: 'bangla', name: 'Bangla', locale: 'bn', flag_emoji: '🇧🇩', path_segment: 'bd' }]; } }, { async catalog() { return undefined; } });
  for (const domain of ['', 'owner_name', '../platform', 'A', 'x'.repeat(65)]) await assert.rejects(service.get(tenant, 'bn', domain), LanguageCatalogInputError);
  assert.equal(languageReads, 0);
  await assert.rejects(service.get(tenant, 'bn', 'text-analysis'), LanguageCatalogNotFoundError);
});
