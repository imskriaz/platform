import assert from 'node:assert/strict';
import type { LanguageManifest, MarketplaceReleaseAttestation, StoredMarketplaceArtifact } from '@platform/marketplace-client';
import { PostgreSQLLanguageMarketplaceRepository, PostgreSQLPluginMarketplaceRepository, PostgreSQLThemeMarketplaceRepository } from './repository.ts';
import test from 'node:test';
import { InvalidMarketplaceInputError, MarketplaceConflictError, MarketplaceForbiddenError, MarketplaceNotFoundError } from './errors.ts';
import { LanguageMarketplaceService, PluginMarketplaceService, ThemeMarketplaceService } from './service.ts';
import type { LanguageMarketplaceEntry, LanguageMarketplaceRepository, MarketplaceActor, MarketplaceAuthorizer, MarketplaceReleaseTarget, MarketplaceTransactionContext, MarketplaceTransactionRunner } from './types.ts';

const actor: MarketplaceActor = {
  user_id: '41', network_id: '7', site_id: '11', platform_admin: false, network_admin: false,
};
const input = {
  language_key: 'bangla', slug: 'bangla-language', name: 'Bangla', summary: 'Bangla language pack',
  description: 'A catalog for Bangla readers.', locale: 'bn', flag_emoji: '🇧🇩',
};
const expectedContext = { userId: '41', networkId: '7', siteId: '11', platformAdmin: false, networkAdmin: false };
const allowed: MarketplaceAuthorizer = { async can_submit() { return true; }, async can_manage() { return false; } };
async function unexpected(): Promise<never> { throw new Error('Unexpected dependency call'); }
const unusedRepository = {
  public_list: unexpected, public_get: unexpected, public_release: unexpected,
  public_dependency: unexpected, admin_list: unexpected, release_target: unexpected, create_release: unexpected, review: unexpected,
};
const artifacts = { put: unexpected, read: unexpected, remove: unexpected, prepareInstallation: unexpected };
const signer = { sign(): never { throw new Error('Unexpected release signing'); } };

function fixture(authorizer = allowed, failure?: Error) {
  const calls: Parameters<LanguageMarketplaceRepository['create']>[] = [];
  const repository: LanguageMarketplaceRepository = {
    ...unusedRepository,
    async create(...args) {
      calls.push(args);
      if (failure) throw failure;
      return {
        ...args[1], id: '101', owner_user_id: args[0].user_id, owner_name: 'Publisher',
        status: 'draft', updated_at: '2026-10-07T00:00:00Z',
      } satisfies LanguageMarketplaceEntry;
    },
  };
  return { service: new LanguageMarketplaceService(repository, artifacts, authorizer, signer), calls };
}

test('Language create composes strict family fields and forwards trusted actor scope', async () => {
  const { service, calls } = fixture();
  for (const locale of ['bn', 'bn-BD', 'eng']) {
    const payload = { ...input, locale };
    const result = await service.create(actor, payload);
    assert.deepEqual(calls.at(-1), [actor, payload, expectedContext]);
    assert.equal(result.language_key, input.language_key);
    assert.equal(result.locale, locale);
    assert.equal(result.flag_emoji, input.flag_emoji);
    assert.equal(result.owner_user_id, actor.user_id);
  }
  assert.equal(calls.length, 3);
});

test('Language create rejects missing, malformed, and oversized inputs before repository calls', async (t) => {
  const { service, calls } = fixture();
  const malformed: [string, unknown][] = [
    ['null', null], ['array', []], ['string', 'language'],
    ['missing locale', { ...input, locale: undefined }],
    ['null locale', { ...input, locale: null }],
    ['non-string locale', { ...input, locale: 4 }],
    ['empty locale', { ...input, locale: '' }],
    ['invalid locale separator', { ...input, locale: 'bn_BD' }],
    ['invalid locale casing', { ...input, locale: 'BN-bd' }],
    ['overlong locale', { ...input, locale: 'bangla' }],
    ['missing flag', { ...input, flag_emoji: undefined }],
    ['null flag', { ...input, flag_emoji: null }],
    ['non-string flag', { ...input, flag_emoji: 4 }],
    ['empty flag', { ...input, flag_emoji: '' }],
    ['short flag', { ...input, flag_emoji: 'x' }],
    ['ordinary characters as flag', { ...input, flag_emoji: 'ab' }],
    ['single indicator as flag', { ...input, flag_emoji: '🇧' }],
    ['three indicators as flag', { ...input, flag_emoji: '🇧🇩🇧' }],
    ['overlong flag', { ...input, flag_emoji: 'x'.repeat(9) }],
    ['untrimmed flag', { ...input, flag_emoji: ` ${input.flag_emoji}` }],
    ['missing language key', { ...input, language_key: undefined }],
    ['malformed language key', { ...input, language_key: '../bangla' }],
    ['unreleaseable language key', { ...input, language_key: 'x'.repeat(65) }],
    ['overlong language key', { ...input, language_key: 'x'.repeat(161) }],
    ['malformed slug', { ...input, slug: '../bangla' }],
    ['overlong slug', { ...input, slug: 'x'.repeat(161) }],
    ['empty name', { ...input, name: '' }],
    ['untrimmed name', { ...input, name: ' Bangla' }],
    ['overlong name', { ...input, name: 'x'.repeat(161) }],
    ['empty summary', { ...input, summary: '' }],
    ['overlong summary', { ...input, summary: 'x'.repeat(501) }],
    ['non-string description', { ...input, description: false }],
    ['overlong description', { ...input, description: 'x'.repeat(100_001) }],
  ];
  for (const [name, payload] of malformed) {
    await t.test(name, async () => {
      await assert.rejects(service.create(actor, payload), InvalidMarketplaceInputError);
      assert.equal(calls.length, 0);
    });
  }
});

test('Language create retains unknown-key and client scope rejection', async (t) => {
  const { service, calls } = fixture();
  for (const field of ['unknown', 'plugin_key', 'theme_key', 'owner_user_id', 'network_id', 'site_id', 'platform_admin', 'status']) {
    await t.test(field, async () => {
      await assert.rejects(service.create(actor, { ...input, [field]: 'injected' }), InvalidMarketplaceInputError);
      assert.equal(calls.length, 0);
    });
  }
});

test('Language create denies forbidden actors before validation or repository calls', async () => {
  const seen: MarketplaceActor[] = [];
  const { service, calls } = fixture({
    async can_submit(value) { seen.push(value); return false; }, can_manage: allowed.can_manage,
  });
  await assert.rejects(service.create(actor, input), MarketplaceForbiddenError);
  await assert.rejects(service.create(actor, null), MarketplaceForbiddenError);
  assert.deepEqual(seen, [actor, actor]);
  assert.equal(calls.length, 0);
});

test('Language create fails closed on authorization failure and preserves repository failures', async () => {
  const failure = new Error('Dependency unavailable');
  const denied = fixture({ can_submit: async () => { throw failure; }, can_manage: allowed.can_manage });
  await assert.rejects(denied.service.create(actor, input), (error) => error === failure);
  assert.equal(denied.calls.length, 0);
  const failed = fixture(allowed, failure);
  await assert.rejects(failed.service.create(actor, input), (error) => error === failure);
  assert.equal(failed.calls.length, 1);
});

test('Language composition does not permit Language extras in Plugin or Theme input', async () => {
  let creates = 0;
  const repository = { ...unusedRepository, create: async () => { creates++; return unexpected(); } };
  const plugin = new PluginMarketplaceService(repository, artifacts, allowed, signer);
  const theme = new ThemeMarketplaceService(repository, artifacts, allowed, signer);
  const { language_key: _key, ...fields } = input;
  await assert.rejects(plugin.create(actor, { ...fields, plugin_key: 'example' }), InvalidMarketplaceInputError);
  await assert.rejects(theme.create(actor, { ...fields, theme_key: 'example' }), InvalidMarketplaceInputError);
  assert.equal(creates, 0);
});

const releaseFamilies = ['plugin', 'theme', 'language'] as const;
type ReleaseFamily = typeof releaseFamilies[number];

for (const family of releaseFamilies) {
  test(`${family} release IDs reject malformed and overflowing PostgreSQL integers before queries`, async () => {
    const failure = new Error('Valid lookup reached the repository');
    let calls = 0;
    const repository = { ...unusedRepository, create: unexpected, async public_release() { calls++; throw failure; } };
    const service = family === 'plugin' ? new PluginMarketplaceService(repository, artifacts, allowed, signer)
      : family === 'theme' ? new ThemeMarketplaceService(repository, artifacts, allowed, signer)
        : new LanguageMarketplaceService(repository, artifacts, allowed, signer);
    for (const value of [null, undefined, 4, '', '0', '-1', '01', '1.1', '9223372036854775808', '9'.repeat(20)]) {
      await assert.rejects(service.publicRelease('entry', value as string), InvalidMarketplaceInputError);
    }
    assert.equal(calls, 0);
    await assert.rejects(service.publicRelease('entry', '9223372036854775807'), error => error === failure);
    assert.equal(calls, 1);
  });

  test(`${family} create bounds shared extension identity and URL slug before persistence`, async () => {
    const calls: Record<string, string>[] = [];
    const repository = { ...unusedRepository, async create(_actor: MarketplaceActor, value: Record<string, string>) {
      calls.push(value);
      return { ...value, plugin_key: value.plugin_key!, theme_key: value.theme_key!, language_key: value.language_key!,
        slug: value.slug!, name: value.name!, summary: value.summary!, description: value.description!, locale: value.locale!, flag_emoji: value.flag_emoji!,
        id: '101', owner_user_id: actor.user_id, owner_name: 'Publisher', status: 'draft' as const, updated_at: '2026-10-11T00:00:00Z' };
    } };
    const service = family === 'plugin'
      ? new PluginMarketplaceService(repository, artifacts, allowed, signer)
      : family === 'theme'
        ? new ThemeMarketplaceService(repository, artifacts, allowed, signer)
        : new LanguageMarketplaceService(repository, artifacts, allowed, signer);
    const payload = { [`${family}_key`]: 'x'.repeat(64), slug: 'x'.repeat(160), name: input.name, summary: input.summary, description: input.description,
      ...(family === 'language' ? { locale: input.locale, flag_emoji: input.flag_emoji } : {}), };
    await service.create(actor, payload);
    assert.equal(calls.length, 1);
    for (const invalid of [
      { ...payload, [`${family}_key`]: 'x'.repeat(65) },
      { ...payload, [`${family}_key`]: 'x'.repeat(161) },
      { ...payload, slug: 'x'.repeat(161) },
      { ...payload, slug: 'submissions' },
      { ...payload, slug: 'submission-access' },
      { ...payload, slug: undefined },
      { ...payload, slug: 4 },
    ]) await assert.rejects(service.create(actor, invalid), InvalidMarketplaceInputError);
    assert.equal(calls.length, 1, 'invalid or reserved identities never reach persistence');
  });
}

const storedArtifact: StoredMarketplaceArtifact = { object_key: `aa/${'a'.repeat(62)}`, sha256: 'a'.repeat(64), size: 100, created: true };
const attestation: MarketplaceReleaseAttestation = { attestation_key_id: 'test', attestation_signature: 'signed' };

function releaseFixture(family: ReleaseFamily, options: {
  target?: MarketplaceReleaseTarget | null; finalTarget?: MarketplaceReleaseTarget | null;
  failureAt?: 'authorization' | 'target' | 'target-commit' | 'put' | 'sign' | 'commit'; denied?: boolean; created?: boolean;
} = {}) {
  const events: string[] = [];
  const contexts: MarketplaceTransactionContext[] = [];
  const queries: { sql: string; values?: readonly unknown[] }[] = [];
  const failure = new Error('Release dependency unavailable');
  const target = { id: '101', key: family === 'language' ? 'bangla' : 'sample', owner_user_id: actor.user_id,
    ...(family === 'language' ? { locale: input.locale, flag_emoji: input.flag_emoji } : {}), };
  const run: MarketplaceTransactionRunner = async (scope, operation) => {
    contexts.push(scope);
    const admission = contexts.length === 1;
    events.push(admission ? 'target' : 'commit');
    if (options.failureAt === (admission ? 'target' : 'commit')) throw failure;
    const result = await operation({
      async query<Row>(sql: string, values?: readonly unknown[]) {
        queries.push({ sql, values });
        let rows: unknown[] = [];
        if (sql.startsWith('SELECT id::TEXT')) {
          const selected = admission ? options.target : options.finalTarget;
          rows = selected === null ? [] : [selected ?? target];
        } else if (sql.startsWith('INSERT INTO') && sql.includes('_marketplace_releases ')) {
          rows = [{ id: '201', version: values?.[1] }];
        }
        return { rows: rows as Row[] };
      },
    });
    if (admission && options.failureAt === 'target-commit') throw failure;
    return result;
  };
  const store = {
    ...artifacts,
    async put(content: Buffer) {
      events.push('put'); assert.ok(content.byteLength > 4);
      if (options.failureAt === 'put') throw failure;
      return { ...storedArtifact, created: options.created ?? true };
    },
    async remove() { events.push('remove'); },
  };
  const authorizer: MarketplaceAuthorizer = {
    async can_submit(value) {
      events.push('authorize'); assert.equal(value, actor);
      if (options.failureAt === 'authorization') throw failure;
      return !options.denied;
    }, can_manage: allowed.can_manage,
  };
  const releaseSigner = { sign(value: Parameters<PluginMarketplaceService['signer']['sign']>[0]) {
    events.push('sign'); assert.equal(value.authority, family);
    assert.equal(value.artifact_sha256, storedArtifact.sha256);
    if (options.failureAt === 'sign') throw failure;
    return attestation;
  } };
  const service = family === 'plugin'
    ? new PluginMarketplaceService(new PostgreSQLPluginMarketplaceRepository(run), store, authorizer, releaseSigner)
    : family === 'theme'
      ? new ThemeMarketplaceService(new PostgreSQLThemeMarketplaceRepository(run), store, authorizer, releaseSigner)
      : new LanguageMarketplaceService(new PostgreSQLLanguageMarketplaceRepository(run), store, authorizer, releaseSigner);
  return { service, events, contexts, queries, failure };
}

for (const family of releaseFamilies) {
  test(`${family} releases deny unauthorized actors and malformed slugs before target lookup or put`, async () => {
    const denied = releaseFixture(family, { denied: true });
    await assert.rejects(denied.service.submitRelease(actor, '../bad', Buffer.alloc(0)), MarketplaceForbiddenError);
    assert.deepEqual(denied.events, ['authorize']);
    const malformed = releaseFixture(family);
    for (const slug of ['', '../bad', 'UPPER', 'x'.repeat(161), undefined, null, 42]) {
      await assert.rejects(malformed.service.submitRelease(actor, slug as string, Buffer.alloc(0)), InvalidMarketplaceInputError);
    }
    assert.deepEqual(malformed.events, Array(7).fill('authorize'));
  });

  test(`${family} releases reject missing and foreign targets in trusted transaction before put`, async () => {
    for (const target of [null, { id: '101', key: 'sample', owner_user_id: '99' }]) {
      const fixture = releaseFixture(family, { target });
      await assert.rejects(fixture.service.submitRelease(actor, 'entry', Buffer.alloc(0)), MarketplaceNotFoundError);
      assert.deepEqual(fixture.events, ['authorize', 'target']);
      assert.deepEqual(fixture.contexts, [expectedContext]);
      assert.match(fixture.queries[0]!.sql, new RegExp(`FROM ${family}_marketplace_entries WHERE slug = \\$1`));
      assert.deepEqual(fixture.queries[0]!.values, ['entry']);
    }
  });

  test(`${family} releases preserve authorization and target dependency failures without put`, async () => {
    for (const failureAt of ['authorization', 'target', 'target-commit'] as const) {
      const fixture = releaseFixture(family, { failureAt });
      await assert.rejects(fixture.service.submitRelease(actor, 'entry', Buffer.alloc(0)), (error) => error === fixture.failure);
      assert.deepEqual(fixture.events, failureAt === 'authorization' ? ['authorize'] : ['authorize', 'target']);
    }
  });

  test(`${family} releases reject malformed archives and manifest mismatch before put`, async () => {
    const invalid = releaseFixture(family);
    await assert.rejects(invalid.service.submitRelease(actor, 'entry', Buffer.alloc(0)));
    assert.deepEqual(invalid.events, ['authorize', 'target']);
    const mismatch = releaseFixture(family, { target: { id: '101', key: 'other', owner_user_id: actor.user_id } });
    await assert.rejects(mismatch.service.submitRelease(actor, 'entry', await releaseArchive(family)), MarketplaceConflictError);
    assert.deepEqual(mismatch.events, ['authorize', 'target']);
  });

  test(`${family} valid release resolves before put, signs and commits with final locked identity checks`, async () => {
    const fixture = releaseFixture(family);
    const release = await fixture.service.submitRelease(actor, 'entry', await releaseArchive(family));
    assert.equal(release.id, '201');
    assert.deepEqual(fixture.events, ['authorize', 'target', 'put', 'sign', 'commit']);
    assert.deepEqual(fixture.contexts, [expectedContext, expectedContext]);
    assert.match(fixture.queries[1]!.sql, /FOR UPDATE$/u);
    const insert = fixture.queries.find(({ sql }) => sql.startsWith('INSERT INTO'))!;
    assert.equal(insert.values?.[0], '101');
    assert.equal(insert.values?.[2], storedArtifact.object_key);
    assert.equal(insert.values?.[9], actor.user_id);
  });

  test(`${family} releases preserve artifact, signer, and commit failures without unsafe compensating deletion`, async () => {
    const archive = await releaseArchive(family);
    for (const failureAt of ['put', 'sign', 'commit'] as const) {
      for (const created of [true, false]) {
        const fixture = releaseFixture(family, { failureAt, created });
        await assert.rejects(fixture.service.submitRelease(actor, 'entry', archive), (error) => error === fixture.failure);
        const expected = ['authorize', 'target', 'put', 'sign', 'commit'];
        assert.deepEqual(fixture.events, expected.slice(0, expected.indexOf(failureAt) + 1));
        assert.ok(!fixture.events.includes('remove'));
      }
    }
  });

  test(`${family} release final transaction rejects changed owner, deleted target, and changed manifest identity`, async () => {
    const archive = await releaseArchive(family);
    for (const finalTarget of [null, { id: '101', key: 'sample', owner_user_id: '99' }, { id: '101', key: 'changed', owner_user_id: actor.user_id }]) {
      const fixture = releaseFixture(family, { finalTarget });
      await assert.rejects(fixture.service.submitRelease(actor, 'entry', archive), finalTarget?.owner_user_id === actor.user_id ? MarketplaceConflictError : MarketplaceNotFoundError);
      assert.deepEqual(fixture.events, ['authorize', 'target', 'put', 'sign', 'commit']);
      assert.match(fixture.queries[1]!.sql, /FOR UPDATE$/u);
      assert.equal(fixture.queries.length, 2, 'no release insert after a failed final identity check');
    }
  });
}

test('Language release metadata mismatches fail before storage and at the final locked target', async () => {
  const archive = await releaseArchive('language');
  for (const metadata of [{ locale: 'en', flag_emoji: input.flag_emoji }, { locale: input.locale, flag_emoji: '🇺🇸' }, {}]) {
    const target = { id: '101', key: 'bangla', owner_user_id: actor.user_id, ...metadata };
    const early = releaseFixture('language', { target });
    await assert.rejects(early.service.submitRelease(actor, 'entry', archive), MarketplaceConflictError);
    assert.deepEqual(early.events, ['authorize', 'target']);
    const late = releaseFixture('language', { finalTarget: target });
    await assert.rejects(late.service.submitRelease(actor, 'entry', archive), MarketplaceConflictError);
    assert.deepEqual(late.events, ['authorize', 'target', 'put', 'sign', 'commit']);
    assert.equal(late.queries.length, 2, 'no release insert for a changed Language target');
  }
});

async function releaseArchive(family: ReleaseFamily): Promise<Buffer> {
  if (family === 'language') {
    const manifest: LanguageManifest = { key: 'bangla', name: 'Bangla', summary: 'Bangla catalog', author: 'Test', version: '1.0.0', hostApi: 1, allowedScopes: ['platform', 'network', 'site'], dependencies: [], locale: 'bn', flagEmoji: '🇧🇩', pathSegment: 'bd', catalogs: [{ textDomain: 'platform', templateEntry: 'platform.pot', sourceEntry: 'platform-bn.po', translationEntry: 'platform-bn.mo' }] };
    const metadata = 'Language: bn\nContent-Type: text/plain; charset=UTF-8\nPlural-Forms: nplurals=2; plural=(n != 1);\n';
    const header = `msgid ""\nmsgstr ${JSON.stringify(metadata)}\n\nmsgid "Hello"\n`;
    return zip([['manifest.json', JSON.stringify(manifest)], ['platform.pot', `${header}msgstr ""\n`], ['platform-bn.po', `${header}msgstr "হ্যালো"\n`], ['platform-bn.mo', buildMO([['', metadata], ['Hello', 'হ্যালো']])]]);
  }
  const base = { key: 'sample', name: 'Sample', summary: 'Sample extension', author: 'Test', version: '1.0.0', hostApi: 1, allowedScopes: ['platform', 'network', 'site'], dependencies: [] };
  if (family === 'plugin') return zip([['manifest.json', JSON.stringify({ ...base, serverEntry: 'server.mjs', translation: { textDomain: 'sample', sourceRoots: ['src'] } })], ['server.mjs', 'export default {};'], ['LICENSE', 'MIT'], ['THIRD_PARTY_NOTICES.txt', 'No third-party code.']]);
  return zip([
    ['manifest.json', JSON.stringify({ ...base, styleEntry: 'style.css', themeConfigEntry: 'theme.json', templatesDirectory: 'templates', slotApiVersion: 4, translation: { textDomain: 'sample', sourceRoots: ['src', 'templates'] } })],
    ['style.css', ':root { --site-primary: #123456; }'], ['theme.json', '{"version":3}'],
    ...['index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found'].map((name) => [`templates/${name}.html`, `<div>@slot('content')</div>`] as const),
  ]);
}

function buildMO(entries: readonly (readonly [string, string])[]): Buffer {
  const sorted = [...entries].sort(([left], [right]) => Buffer.compare(Buffer.from(left), Buffer.from(right)));
  const originals = sorted.map(([value]) => Buffer.from(value));
  const translations = sorted.map(([, value]) => Buffer.from(value));
  const originalTable = 28; const translationTable = originalTable + sorted.length * 8;
  let offset = translationTable + sorted.length * 8;
  const originalOffsets = originals.map((value) => { const start = offset; offset += value.length + 1; return start; });
  const translationOffsets = translations.map((value) => { const start = offset; offset += value.length + 1; return start; });
  const content = Buffer.alloc(offset);
  content.writeUInt32LE(0x950412de, 0); content.writeUInt32LE(sorted.length, 8); content.writeUInt32LE(originalTable, 12); content.writeUInt32LE(translationTable, 16);
  originals.forEach((value, index) => { content.writeUInt32LE(value.length, originalTable + index * 8); content.writeUInt32LE(originalOffsets[index]!, originalTable + index * 8 + 4); value.copy(content, originalOffsets[index]!); });
  translations.forEach((value, index) => { content.writeUInt32LE(value.length, translationTable + index * 8); content.writeUInt32LE(translationOffsets[index]!, translationTable + index * 8 + 4); value.copy(content, translationOffsets[index]!); });
  return content;
}

function zip(entries: readonly (readonly [string, string | Buffer])[]): Buffer {
  const localParts: Buffer[] = []; const centralParts: Buffer[] = []; let offset = 0;
  for (const [name, value] of entries) {
    const nameBytes = Buffer.from(name); const content = Buffer.isBuffer(value) ? value : Buffer.from(value);
    let crc = 0xffffffff;
    for (const byte of content) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
    const checksum = (crc ^ 0xffffffff) >>> 0;
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4);
    local.writeUInt32LE(checksum, 14); local.writeUInt32LE(content.length, 18); local.writeUInt32LE(content.length, 22); local.writeUInt16LE(nameBytes.length, 26);
    localParts.push(local, nameBytes, content);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt32LE(checksum, 16); central.writeUInt32LE(content.length, 20); central.writeUInt32LE(content.length, 24); central.writeUInt16LE(nameBytes.length, 28); central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBytes); offset += local.length + nameBytes.length + content.length;
  }
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralParts.reduce((sum, part) => sum + part.length, 0), 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, ...centralParts, end]);
}
