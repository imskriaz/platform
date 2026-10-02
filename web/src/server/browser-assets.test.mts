import assert from 'node:assert/strict';
import test from 'node:test';
import { pluginUiImportMap, productionBrowserAssets } from './browser-assets.ts';

test('application entry wins over SDK ordering and shares dependency CSS', () => {
  const html = productionBrowserAssets({
    'src/extensions/trusted-ui/host-sdk.ts': { file: 'assets/sdk.js', isEntry: true, imports: ['shared'] },
    'index.html': { file: 'assets/application.js', isEntry: true, imports: ['shared'], css: ['assets/application.css'] },
    shared: { file: 'assets/shared.js', css: ['assets/shared.css'] },
  });
  assert.match(html, /"@platform\/plugin-ui-sdk\/v1":"\/assets\/sdk.js"/u);
  assert.match(html, /type="module" src="\/assets\/application.js"/u);
  assert.equal(html.split('href="/assets/shared.css"').length - 1, 1);
  assert.ok(html.indexOf('type="importmap"') < html.indexOf('type="module"'));
});

test('incomplete manifests and escaping paths fail closed', () => {
  assert.throws(() => productionBrowserAssets({}), /unavailable/u);
  assert.throws(() => productionBrowserAssets({
    'index.html': { file: 'assets/../escape.js', isEntry: true },
    'src/extensions/trusted-ui/host-sdk.ts': { file: 'assets/sdk.js', isEntry: true },
  }), /invalid/u);
  assert.ok(!pluginUiImportMap('</script>').includes('</script></script>'));
});
