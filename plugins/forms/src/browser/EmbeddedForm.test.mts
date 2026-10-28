import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('./EmbeddedForm.tsx', import.meta.url), 'utf8');

test('consented progress debounce cancels superseded writes, skips offline/disposed sessions and never writes on reconnect', async () => {
  const file = ts.createSourceFile('EmbeddedForm.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let declaration: ts.FunctionDeclaration | undefined;
  const visit = (node: ts.Node) => { if (ts.isFunctionDeclaration(node) && node.name?.text === 'scheduleProgressSave') declaration = node; ts.forEachChild(node, visit); };
  visit(file); assert.ok(declaration);
  const javascript = ts.transpileModule(`${(declaration as ts.FunctionDeclaration).getText(file)}\nreturn scheduleProgressSave;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const timer = { current: undefined as number | undefined }; const consent = { current: false }; const mounted = { current: true }; const navigator = { onLine: true };
  const pending = new Map<number, () => void>(); let sequence = 0; let writes = 0; const messages: string[] = [];
  const save = { current: async () => { writes += 1; } };
  const schedule = new Function('progressTimer', 'progressConsentRef', 'mounted', 'navigator', 'saveProgressRef', 'setDraftMessage', '__', 'setTimeout', 'clearTimeout', javascript)(
    timer, consent, mounted, navigator, save, (message: string) => messages.push(message), (message: string) => message,
    (callback: () => void, milliseconds: number) => { assert.equal(milliseconds, 2_000); const key = ++sequence; pending.set(key, callback); return key; }, (key: number) => pending.delete(key),
  ) as () => void;
  const fire = async () => { const callbacks = [...pending.values()]; pending.clear(); callbacks.forEach((callback) => callback()); await Promise.resolve(); };
  schedule(); assert.equal(pending.size, 0);
  consent.current = true; schedule(); schedule(); assert.equal(pending.size, 1); await fire(); assert.equal(writes, 1);
  navigator.onLine = false; schedule(); await fire(); assert.equal(writes, 1); assert.match(messages[0]!, /offline/u);
  navigator.onLine = true; await fire(); assert.equal(writes, 1, 'connection changes alone do not schedule a write');
  schedule(); consent.current = false; await fire(); assert.equal(writes, 1);
  consent.current = true; schedule(); mounted.current = false; await fire(); assert.equal(writes, 1);
  assert.doesNotMatch(source, /addEventListener\(['"]online['"]/u);
});

test('uses the canonical SchemaForm and retry-safe authenticated submission flow', () => {
  assert.match(source, /<SchemaForm/);
  assert.match(source, /crypto\.randomUUID\(\)/);
  assert.match(source, /fingerprint/);
  assert.match(source, /Sign in to complete this form/);
  assert.match(source, /encodeURIComponent\(returnTo\)/);
  assert.match(source, /Your answers are still here/);
  assert.match(source, /confirmation\.type/);
  assert.match(source, /window\.location\.assign/);
  assert.match(source, /confirmation\.page/);
});

test('renders quiet success without exposing replay or provider details', () => {
  assert.match(source, /Response received/);
  assert.doesNotMatch(source, /\{\s*(?:result|receipt)\.(?:replayed|submission_key)\s*\}/);
  assert.match(source, /confirmation=\{result\.confirmation\}/);
  assert.doesNotMatch(source, /submittedConfirmation|resolveFormConfirmation/);
});
