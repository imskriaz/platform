import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./AdminShell.tsx', import.meta.url), 'utf8');

test('AdminShell exposes an accessible bounded navigation resize handle', () => {
  assert.match(source, /role="separator"/u);
  assert.match(source, /aria-orientation="vertical"/u);
  assert.match(source, /onPointerDown=\{navigationResizeStart\}/u);
  assert.match(source, /onKeyDown=\{navigationResizeKeyDown\}/u);
  assert.match(source, /ADMIN_NAVIGATION_MIN_WIDTH/u);
  assert.match(source, /rememberAdminNavigationWidth/u);
});
