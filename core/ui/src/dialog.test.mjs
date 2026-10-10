import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('dialog content keeps header, body, and footer in a bounded scrollable column', async () => {
  const source = await readFile(new URL('./dialog.tsx', import.meta.url), 'utf8');
  assert.match(source, /max-h-\[calc\(100dvh-2rem\)\][^\n]+flex-col/u);
  assert.match(source, /min-h-0 flex-1 overflow-y-auto/u);
  assert.match(source, /max-h-\[calc\(100dvh-2rem\)\]/u);
  assert.match(source, /min-w-0 max-w-full min-h-0 flex-1 overflow-y-auto/u);
});

test('dialog content binds shared opener capture and restoration without replacing custom handlers', async () => {
  const source = await readFile(new URL('./dialog.tsx', import.meta.url), 'utf8');
  assert.match(source, /focusHandlers\.current!\.open\(event, onOpenAutoFocus\)/u);
  assert.match(source, /DialogPrimitive\.Root modal=\{modal\}/u);
  assert.match(source, /focusHandlers\.current!\.close\(event, onCloseAutoFocus, modal\)/u);
});
