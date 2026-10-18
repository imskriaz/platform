import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

test('field authoring resolves separately and stays outside the runtime UI module graph', async () => {
  const builder = new URL('./field-schema-builder.tsx', import.meta.url).href;
  assert.equal(import.meta.resolve('@platform/ui/field-schema-builder'), builder);
  const pending = [new URL('./index.ts', import.meta.url).href];
  const visited = new Set();
  while (pending.length) {
    const file = pending.pop();
    if (visited.has(file)) continue;
    visited.add(file);
    assert.notEqual(file, builder, 'Runtime UI must not evaluate the field-authoring component.');
    const source = ts.createSourceFile(file, await readFile(new URL(file), 'utf8'), ts.ScriptTarget.Latest, true);
    for (const node of source.statements) {
      if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) continue;
      if (!node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) continue;
      if (ts.isImportDeclaration(node)) {
        const clause = node.importClause;
        if (clause?.isTypeOnly || clause && !clause.name && clause.namedBindings
          && ts.isNamedImports(clause.namedBindings) && clause.namedBindings.elements.every(item => item.isTypeOnly)) continue;
      } else if (node.isTypeOnly || node.exportClause && ts.isNamedExports(node.exportClause)
        && node.exportClause.elements.every(item => item.isTypeOnly)) continue;
      const name = node.moduleSpecifier.text;
      if (name === '@platform/ui' || name.startsWith('@platform/ui/')) {
        pending.push(import.meta.resolve(name));
        continue;
      }
      if (!name.startsWith('.')) continue;
      const target = [name, name + '.ts', name + '.tsx', name + '/index.ts', name + '/index.tsx']
        .map(candidate => new URL(candidate, file)).find(candidate => existsSync(candidate));
      assert.ok(target, `Missing runtime UI dependency: ${name}`);
      pending.push(target.href);
    }
  }
});
