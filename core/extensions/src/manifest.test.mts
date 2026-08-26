import assert from 'node:assert/strict';
import test from 'node:test';
import { validateExtensionDependencyGraph, validateExtensionIdentity } from './manifest.ts';
const manifest = (key: string, dependencies: readonly { key: string; version: string }[] = []) => ({ key, name: key, summary: 'Extension', version: '1.0.0', hostApi: 1, allowedScopes: ['site'] as const, dependencies });
test('validates framework identity and dependency graphs', () => { const one = validateExtensionIdentity(manifest('one'), 'Plugin'); const two = validateExtensionIdentity(manifest('two', [{ key: 'one', version: '1.0.0' }]), 'Plugin'); validateExtensionDependencyGraph([one, two], 'Plugin'); assert.throws(() => validateExtensionDependencyGraph([manifest('one', [{ key: 'one', version: '1.0.0' }])], 'Theme'), /cycle/u); });
