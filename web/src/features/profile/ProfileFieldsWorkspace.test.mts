import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { createFieldDefinition, createFieldGroupDefinition, validateFieldSchemaDefinition, validateFieldSchemaOverrides, flattenFields, flattenGroups } from '@platform/field';

const source = await readFile(new URL('./ProfileFieldsWorkspace.tsx', import.meta.url), 'utf8');
const tree = ts.createSourceFile('ProfileFieldsWorkspace.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const declaration = tree.statements.find((node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && node.name?.text === 'useProfileFieldReload');
assert.ok(declaration);
const compiled = ts.transpileModule(`${declaration.getText(tree)}\nuseProfileFieldReload;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;

function schema(revision = 'a', label = 'Original') {
  return { context_key: 'profile', schema_key: 'default', revision: revision.repeat(43), groups: [
    { ...createFieldGroupDefinition({ key: 'details', label: 'Details', fields: [{ ...createFieldDefinition({ key: 'note', label }), id: '11' }] }), id: '10' },
  ] };
}
function network(revision = 'a') {
  return { platform: schema(), inherited: schema(), owned: schema(revision), effective: schema(revision), overrides: { fields: {}, groups: {} }, revision: revision.repeat(43) };
}

function fixture(area: 'platform' | 'network') {
  const slots: { value: unknown; cleanup?: () => void }[] = [];
  let cursor = 0;
  let effects: (() => void)[] = [];
  const original = area === 'platform' ? schema() : network();
  const state = {
    consent: true, online: true, publishing: false, site: '/', confirmations: 0, reads: 0,
    saved: original as unknown, cached: undefined as unknown, signal: undefined as AbortSignal | undefined,
    cancel: async () => {},
    read: async (): Promise<unknown> => area === 'platform' ? schema('b', 'Remote') : network('b'),
  };
  const context = {
    AbortController, validateFieldSchemaDefinition, validateFieldSchemaOverrides, flattenFields, flattenGroups,
    useQueryClient: () => ({
      async cancelQueries() { return state.cancel(); },
      setQueryData(_key: unknown, value: unknown) { state.cached = value; },
    }),
    useSiteBasePath: () => state.site,
    useState(initial: unknown) {
      const slot = slots[cursor++] ??= { value: initial };
      return [slot.value, (value: unknown) => { slot.value = value; }];
    },
    useRef(initial: unknown) { return (slots[cursor++] ??= { value: { current: initial } }).value; },
    useEffect(effect: () => (() => void)) {
      const index = cursor++;
      if (slots[index]) return;
      const slot: { value: unknown; cleanup?: () => void } = slots[index] = { value: undefined };
      effects.push(() => { slot.cleanup = effect(); });
    },
    queryKeys: { platformProfileFields: ['platform'], networkProfileFields: ['network'] },
    apiRequest: async (path: string, options: { signal: AbortSignal }) => {
      assert.equal(path, `/api/v1/admin/${area}/profile-fields`);
      state.signal = options.signal; state.reads++; return state.read();
    },
    navigator: { get onLine() { return state.online; } },
    window: { confirm() { state.confirmations++; return state.consent; } },
  };
  const hook = vm.runInNewContext(compiled, context) as (
    area: string, source: unknown, dirty: boolean, conflict: boolean, publishing: boolean, message: string, accept: (value: unknown) => void,
  ) => { busy: { current?: AbortController }; pending: boolean; error: boolean; reload: () => Promise<void> };
  const render = () => {
    cursor = 0;
    const value = hook(area, original, true, true, state.publishing, 'Discard changes?', saved => { state.saved = saved; });
    const scheduled = effects; effects = []; scheduled.forEach(effect => effect());
    return value;
  };
  render();
  return { state, render, original, cleanup: () => slots.forEach(slot => slot.cleanup?.()) };
}

for (const area of ['platform', 'network'] as const) {
  test(`${area} Profile conflict reload confirms, retains drafts on failures, then accepts a validated fresh source`, async () => {
    const f = fixture(area);
    f.state.consent = false; await f.render().reload();
    assert.equal(f.state.reads, 0); assert.equal(f.state.saved, f.original);
    f.state.consent = true; f.state.online = false; await f.render().reload();
    assert.equal(f.state.reads, 0); assert.equal(f.render().error, true);
    f.state.online = true;
    const success = f.state.read;
    for (const read of [
      async () => { throw new Error('timeout'); },
      async () => undefined,
      async () => f.original,
      async () => area === 'platform' ? { ...schema('b'), context_key: 'post' } : { ...network('b'), owned: undefined },
      async () => area === 'platform' ? { ...schema('b'), groups: 'invalid' } : { ...network('b'), overrides: { fields: [], groups: {} } },
    ]) {
      f.state.read = read; await f.render().reload();
      assert.equal(f.state.saved, f.original); assert.equal(f.state.cached, undefined);
      assert.equal(f.render().error, true); assert.equal(f.render().pending, false);
    }
    f.state.read = success; await f.render().reload();
    assert.notEqual(f.state.saved, f.original); assert.equal(f.state.saved, f.state.cached);
    assert.equal(f.render().error, false); assert.equal(f.render().pending, false);
    assert.equal(f.state.signal?.aborted, true);
    f.cleanup();
  });

  test(`${area} Profile reload fences duplicates, publishing, unmount and Site round trips`, async () => {
    const publishing = fixture(area); publishing.state.publishing = true; await publishing.render().reload();
    assert.equal(publishing.state.reads, 0); assert.equal(publishing.state.confirmations, 0); publishing.cleanup();
    for (const interruption of ['none', 'unmount', 'site', 'cancel']) {
      const f = fixture(area); let resolve!: (value: unknown) => void;
      f.state.read = () => new Promise(accept => { resolve = accept; });
      const reload = f.render().reload;
      const pending = reload(); await new Promise<void>(resolveTurn => setImmediate(resolveTurn)); await reload();
      assert.equal(f.state.reads, 1); assert.equal(f.state.confirmations, 1); assert.equal(f.render().pending, true);
      if (interruption === 'unmount') { f.cleanup(); assert.equal(f.state.signal?.aborted, true); }
      if (interruption === 'site') { f.state.site = '/other'; f.render(); f.state.site = '/'; f.render(); }
      if (interruption === 'cancel') f.render().busy.current?.abort();
      resolve(area === 'platform' ? schema('b') : network('b')); await pending;
      assert.equal(f.state.saved === f.original, interruption !== 'none');
      if (interruption !== 'none') assert.equal(f.state.cached, undefined);
      if (interruption !== 'unmount') assert.equal(f.render().pending, false);
      f.cleanup();
    }
  });

  test(`${area} Profile reload retains drafts when query cancellation fails or the owner changes before reading`, async () => {
    const failed = fixture(area);
    failed.state.cancel = async () => { throw new Error('cancel failed'); };
    await failed.render().reload();
    assert.equal(failed.state.reads, 0); assert.equal(failed.state.saved, failed.original);
    assert.equal(failed.render().error, true); assert.equal(failed.render().pending, false); failed.cleanup();

    const f = fixture(area); let finish!: () => void;
    f.state.cancel = () => new Promise<void>(resolve => { finish = resolve; });
    const staleReload = f.render().reload;
    const pending = staleReload();
    assert.equal(f.render().pending, true);
    f.state.site = '/other'; f.render(); f.state.site = '/'; f.render();
    finish(); await pending; await staleReload();
    assert.equal(f.state.reads, 0); assert.equal(f.state.saved, f.original);
    assert.equal(f.state.cached, undefined); assert.equal(f.render().pending, false); f.cleanup();
  });
}

test('Network Profile reload rejects malformed override contents and accepts canonical field and group overrides', async () => {
  const f = fixture('network');
  for (const overrides of [
    { fields: { 'missing': { general: { label: 'Remote' } } }, groups: {} },
    { fields: { '11': { input: { required: 'invalid' } } }, groups: {} },
    { fields: {}, groups: { 'missing': { label: 'Remote' } } },
    { fields: {}, groups: { '10': null } },
    { fields: {}, groups: { '10': [] } },
    { fields: {}, groups: { '10': { label: '' } } },
    { fields: {}, groups: { '10': { sort_order: -1 } } },
    { fields: {}, groups: { '10': { step: { key: 'bad key', label: 'Remote', sort_order: 0 } } } },
    { fields: {}, groups: { '10': { key: 'renamed' } } },
  ]) {
    f.state.read = async () => ({ ...network('b'), overrides });
    await f.render().reload();
    assert.equal(f.state.saved, f.original); assert.equal(f.state.cached, undefined);
    assert.equal(f.render().error, true); assert.equal(f.render().pending, false);
  }
  const valid = { ...network('b'), overrides: { fields: { '11': { input: { required: true } } }, groups: { '10': { label: 'Remote', step: null } } } };
  f.state.read = async () => valid;
  await f.render().reload();
  assert.equal(f.state.saved, valid); assert.equal(f.state.cached, valid); assert.equal(f.render().error, false);
  f.cleanup();
});

test('Profile conflict remains visible through further edits and blocks publishing until explicit reload', () => {
  assert.equal((source.match(/if \(!conflict\) update\.reset\(\)/gu) ?? []).length, 4);
  assert.equal((source.match(/open=\{reviewOpen && !conflict\}/gu) ?? []).length, 2);
  assert.equal((source.match(/queryError=\{!(?:draft|source) \? query\.error : null\}/gu) ?? []).length, 2);
  assert.equal((source.match(/conflict \|\| query\.error \|\| recovery\.busy\.current \|\| update\.isPending/gu) ?? []).length, 2);
  assert.equal((source.match(/<fieldset disabled=\{recovery\.pending \|\| update\.isPending\} inert=\{recovery\.pending \|\| update\.isPending\}/gu) ?? []).length, 2);
});
