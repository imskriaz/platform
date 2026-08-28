import assert from 'node:assert/strict';
import test from 'node:test';
import type { ThemeManifest } from '@platform/extensions';
import { CompiledThemeRegistry } from './registry.ts';

const theme = (key: string, dependencies: ThemeManifest['dependencies'] = []): ThemeManifest => ({
  key,
  name: key,
  summary: `${key} Theme.`,
  author: 'Platform Core Team',
  version: '1.0.0',
  hostApi: 1,
  allowedScopes: ['platform', 'network', 'site'],
  dependencies,
  slotApiVersion: 1,
  styleEntry: 'style.css',
  themeConfigEntry: 'theme.json',
  templatesDirectory: 'templates',
  translation: { textDomain: key, sourceRoots: ['src'] },
});

test('compiled Theme registry rejects malformed and unavailable dependencies', () => {
  assert.throws(() => new CompiledThemeRegistry([{ ...theme('default'), version: 'latest' }]), /invalid/u);
  assert.throws(() => new CompiledThemeRegistry([
    theme('default'),
    theme('dependent', [{ key: 'missing', version: '1.0.0' }]),
  ]), /requires unavailable dependency/u);
});

test('compiled Theme registry rejects dependency cycles', () => {
  assert.throws(() => new CompiledThemeRegistry([
    theme('default', [{ key: 'second', version: '1.0.0' }]),
    theme('second', [{ key: 'default', version: '1.0.0' }]),
  ]), /dependency cycle/u);
});
