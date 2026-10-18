import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { adminThemePersistenceScope } from '../../extensions/admin-theme-selection.ts';
import { adminThemeStyle, installedAdminThemeRegistry } from '../../extensions/admin-theme.tsx';

const source = await readFile(new URL('./AdminEntry.tsx', import.meta.url), 'utf8');

test('standalone Customiser uses the same scoped Admin Theme selection and provider without shell chrome', () => {
  const parsed = ts.createSourceFile('AdminEntry.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const boundary = parsed.statements.find((statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === 'CustomiserEntry');
  assert.ok(boundary);
  const compiled = ts.transpileModule(`export ${boundary.getText(parsed)}`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const registry = installedAdminThemeRegistry; const selectTheme = () => true; const chosen = registry.keys()[0];
  const designSystem = { control_height: 48, component_gap: 20 };
  const scopes: string[] = [];
  const jsx = (type: unknown, props: Record<string, unknown>) => ({ type, props });
  const loaded = { exports: {} as { CustomiserEntry: (props: { environment: { network_id: string; site_id: string } }) => ReturnType<typeof jsx> } };
  const execute = vm.runInNewContext(`(function(require,module,exports){${compiled}\n})`, {
    AdminThemeProvider: 'AdminThemeProvider', CustomiserWorkspace: 'CustomiserWorkspace', Suspense: 'Suspense', WorkspaceLoading: 'WorkspaceLoading',
    installedAdminThemeRegistry: registry, adminThemePersistenceScope, adminThemeStyle,
    useApiInfo: () => ({ data: { design_system: designSystem } }),
    useAdminThemeSelection: ({ registry: selectedRegistry, persistenceScope }: { registry: unknown; persistenceScope: string }) => {
      assert.equal(selectedRegistry, registry); scopes.push(persistenceScope); return { themeKey: chosen, selectTheme };
    },
  });
  execute((name: string) => name === 'react/jsx-runtime' ? { jsx, jsxs: jsx } : assert.fail(name), loaded, loaded.exports);
  for (const environment of [{ network_id: '1', site_id: '2' }, { network_id: '1', site_id: '3' }]) {
    const rendered = loaded.exports.CustomiserEntry({ environment });
    assert.equal(rendered.type, 'AdminThemeProvider'); assert.equal(rendered.props.registry, registry);
    assert.equal(rendered.props.designSystem, designSystem);
    assert.equal(rendered.props.themeKey, chosen); assert.equal(rendered.props.onSelectTheme, selectTheme);
    const styled = rendered.props.children as ReturnType<typeof jsx>;
    assert.equal(styled.type, 'div'); assert.equal(styled.props.className, 'contents');
    assert.equal((styled.props.style as Record<string, unknown>)['--admin-navigation-width'], registry.resolve(chosen).theme.tokens['layout.navigation']);
    const children = styled.props.children as ReturnType<typeof jsx>;
    assert.equal(children.type, 'Suspense'); assert.equal((children.props.children as ReturnType<typeof jsx>).type, 'CustomiserWorkspace');
  }
  assert.equal(scopes[0], adminThemePersistenceScope({ area: 'site', networkID: '1', siteID: '2' }));
  assert.equal(scopes[1], adminThemePersistenceScope({ area: 'site', networkID: '1', siteID: '3' }));
  assert.notEqual(scopes[0], scopes[1]);
});

test('connects the three independent lifecycle destinations', () => {
  assert.match(source, /destination === 'plugins'.*<PluginsWorkspace/su);
  assert.match(source, /destination === 'themes'.*<ThemesWorkspace/su);
  assert.match(source, /destination === 'languages'.*<LanguagesWorkspace/su);
});

test('distinguishes Plugin lifecycle query failures from inactive Plugins', () => {
  assert.match(source, /error: profilePlugin\.data \? null : profilePlugin\.error/u);
  assert.match(source, /error: membershipsPlugin\.data \? null : membershipsPlugin\.error/u);
  assert.match(source, /if \(error\)[\s\S]*?<ErrorState[\s\S]*?onRetry=\{onRetry\}/u);
});
