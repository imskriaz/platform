import assert from 'node:assert/strict';
import test from 'node:test';
import { CompiledPackageCatalog, DEFAULT_THEME_KEY, compiledPackageCatalog } from './catalog.ts';

test('exposes immutable core post types and compiled package manifests', () => {
  const catalog = compiledPackageCatalog();

  assert.deepEqual(catalog.types().map(({ key }) => key), ['post', 'page']);
  assert.deepEqual(catalog.languages().map(({ key }) => key), ['english', 'bangla']);
  assert.deepEqual(catalog.themes().map(({ key }) => key), [DEFAULT_THEME_KEY]);
  assert.equal(catalog.defaultTheme().key, DEFAULT_THEME_KEY);
  assert.deepEqual(catalog.manifests().map(({ key }) => key), [
    'english',
    'bangla',
    DEFAULT_THEME_KEY,
    'forms',
    'profile',
    'memberships',
  ]);
  assert.deepEqual(catalog.roleContributions().map(({ owner }) => owner), ['forms', 'profile', 'memberships']);
  assert.deepEqual(catalog.blocks().types().map(({ key, owner }) => ({ key, owner })), [
    { key: 'core.container', owner: 'core' },
    { key: 'core.section', owner: 'core' },
    { key: 'core.columns', owner: 'core' },
    { key: 'core.heading', owner: 'core' },
    { key: 'core.text', owner: 'core' },
    { key: 'core.rich-text', owner: 'core' },
    { key: 'core.image', owner: 'core' },
    { key: 'core.button', owner: 'core' },
    { key: 'core.query', owner: 'core' },
    { key: 'core.post-card', owner: 'core' },
    { key: 'core.form', owner: 'core' },
    { key: 'core.input', owner: 'core' },
  ]);
  assert.equal(Object.isFrozen(catalog.types()), true);
  assert.equal(Object.isFrozen(catalog.languages()), true);
  assert.equal(Object.isFrozen(catalog.themes()), true);
  assert.equal(Object.isFrozen(catalog.defaultTheme().theme), true);
});

test('rejects mismatched package discriminants and role ownership', () => {
  const theme = {
    type: 'theme',
    manifest: {
      key: 'default-theme', type: 'theme', name: 'Default', summary: 'Default theme.',
      version: '1.0.0', hostApi: 1, allowedScopes: ['platform'], dependencies: [],
      theme: { isDefault: true, slotApiVersion: 1 },
    },
  } as const;
  assert.throws(() => new CompiledPackageCatalog([
    theme,
    {
      type: 'module',
      manifest: { ...theme.manifest, key: 'broken', type: 'theme' },
    } as never,
  ]), /Compiled module registration.*invalid/u);
  assert.throws(() => new CompiledPackageCatalog([
    theme,
    {
      type: 'module',
      manifest: {
        key: 'forms', type: 'module', name: 'Forms', summary: 'Forms.', version: '1.0.0',
        hostApi: 1, allowedScopes: ['site'], dependencies: [],
      },
      roleContribution: { owner: 'other', groups: [], capabilities: [] },
    } as never,
  ]), /must own its role contribution/u);
});

test('accepts module-owned post types through the compiled Core registry', () => {
  const theme = {
    type: 'theme',
    manifest: {
      key: 'default-theme', type: 'theme', name: 'Default', summary: 'Default theme.',
      version: '1.0.0', hostApi: 1, allowedScopes: ['platform'], dependencies: [],
      theme: { isDefault: true, slotApiVersion: 1 },
    },
  } as const;
  const postType = {
    key: 'event',
    owner: 'events',
    labels: {
      name: 'Events', singular_name: 'Event', add_new_item: 'Add new event', edit_item: 'Edit event',
      view_item: 'View event', search_items: 'Search events', not_found: 'No events found',
    },
    capability_key: 'events.content', public: true, hierarchical: false, rewrite_base: 'events',
    editor_features: ['title', 'editor'] as string[], taxonomies: [] as string[], menu_order: 300,
  } as const;
  const catalog = new CompiledPackageCatalog([
    theme,
    {
      type: 'module',
      manifest: { key: 'events', type: 'module', name: 'Events', summary: 'Events.', version: '1.0.0', hostApi: 1, allowedScopes: ['site'], dependencies: [] },
      registerPostTypes: ({ register_post_type }) => register_post_type(postType.key, {
        labels: postType.labels,
        capability_key: postType.capability_key,
        public: postType.public,
        hierarchical: postType.hierarchical,
        rewrite: { slug: postType.rewrite_base },
        supports: postType.editor_features,
        taxonomies: postType.taxonomies,
        menu_position: postType.menu_order,
      }),
    },
  ]);
  assert.deepEqual(catalog.types().map(({ key, owner }) => ({ key, owner })), [
    { key: 'post', owner: 'core' },
    { key: 'page', owner: 'core' },
    { key: 'event', owner: 'events' },
  ]);
  assert.equal(Object.isFrozen(catalog.types()[0]), true);
});

test('accepts module-owned blocks through the compiled Core registry', () => {
  const theme = {
    type: 'theme',
    manifest: {
      key: 'default-theme', type: 'theme', name: 'Default', summary: 'Default theme.',
      version: '1.0.0', hostApi: 1, allowedScopes: ['platform'], dependencies: [],
      theme: { isDefault: true, slotApiVersion: 1 },
    },
  } as const;
  const catalog = new CompiledPackageCatalog([
    theme,
    {
      type: 'module',
      manifest: { key: 'events', type: 'module', name: 'Events', summary: 'Events.', version: '1.0.0', hostApi: 1, allowedScopes: ['site'], dependencies: [] },
      registerBlocks: ({ register_block }) => register_block({
        key: 'events.event-card', owner: 'events', category: 'Content', label: 'Event card', icon: 'event',
        supports: ['responsive'], schema: {}, render_type: 'component',
      }),
    },
  ]);
  assert.equal(catalog.blocks().get('events.event-card')?.owner, 'events');
});

test('rejects duplicate keys and dependency failures before executing registrars', () => {
  let registrarCalls = 0;
  const theme = {
    type: 'theme',
    manifest: {
      key: 'default-theme', type: 'theme', name: 'Default', summary: 'Default theme.',
      version: '1.0.0', hostApi: 1, allowedScopes: ['platform'], dependencies: [],
      theme: { isDefault: true, slotApiVersion: 1 },
    },
  } as const;
  const module = (key: string, dependencies: readonly { key: string; version: string }[] = []) => ({
    type: 'module' as const,
    manifest: {
      key, type: 'module' as const, name: key, summary: `${key}.`, version: '1.0.0',
      hostApi: 1, allowedScopes: ['site'] as const, dependencies,
    },
    registerPostTypes() { registrarCalls += 1; },
  });

  assert.throws(() => new CompiledPackageCatalog([theme, module('events'), module('events')]), /Duplicate compiled package key/u);
  assert.equal(registrarCalls, 0);
  assert.throws(() => new CompiledPackageCatalog([
    theme,
    module('events', [{ key: 'missing', version: '1.0.0' }]),
  ]), /dependency "missing".*missing/u);
  assert.equal(registrarCalls, 0);
  assert.throws(() => new CompiledPackageCatalog([
    theme,
    module('base'),
    module('events', [{ key: 'base', version: '2.0.0' }]),
  ]), /dependency "base".*incompatible/u);
  assert.equal(registrarCalls, 0);
});

test('rejects dependency cycles deterministically before executing registrars', () => {
  let registrarCalls = 0;
  const registrations = [
    {
      type: 'theme',
      manifest: {
        key: 'default-theme', type: 'theme', name: 'Default', summary: 'Default theme.',
        version: '1.0.0', hostApi: 1, allowedScopes: ['platform'], dependencies: [],
        theme: { isDefault: true, slotApiVersion: 1 },
      },
    },
    {
      type: 'module',
      manifest: { key: 'alpha', type: 'module', name: 'Alpha', summary: 'Alpha.', version: '1.0.0', hostApi: 1, allowedScopes: ['site'], dependencies: [{ key: 'beta', version: '1.0.0' }] },
      registerBlocks() { registrarCalls += 1; },
    },
    {
      type: 'module',
      manifest: { key: 'beta', type: 'module', name: 'Beta', summary: 'Beta.', version: '1.0.0', hostApi: 1, allowedScopes: ['site'], dependencies: [{ key: 'alpha', version: '1.0.0' }] },
      registerBlocks() { registrarCalls += 1; },
    },
  ] as const;

  assert.throws(
    () => new CompiledPackageCatalog(registrations),
    /Compiled package dependency cycle: alpha -> beta -> alpha/u,
  );
  assert.equal(registrarCalls, 0);
});
