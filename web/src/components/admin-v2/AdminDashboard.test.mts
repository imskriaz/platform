import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./AdminDashboard.tsx', import.meta.url), 'utf8');

test('keeps workspace navigation left and connection behavior right in the compact dashboard layout', () => {
  const left = source.indexOf("__('Enable workspace (Experimental)')");
  const address = source.indexOf("__('Shared dashboard address')");
  const right = source.indexOf("__('Workspace connection')");
  const online = source.indexOf("__('Keep connections online')");
  assert.ok(left >= 0 && left < address);
  assert.ok(address < right && right < online);
  assert.match(source, /xl:grid-cols-2/u);
  assert.match(source, /href="\/admin\/platform"/u);
  assert.match(source, /className="flex min-h-11 min-w-0 max-w-\[65%\] items-center justify-end/u);
  assert.match(source, /<span className="truncate">\/admin\/platform<\/span>/u);
  assert.doesNotMatch(source, /__\('\/admin\/platform'\)/u);
});

test('describes automatic reconnection without claiming a live connection state', () => {
  assert.match(source, /__\('Live updates reconnect when you return online\.'\)/u);
  assert.match(source, /__\('Automatic reconnect'\)/u);
  assert.doesNotMatch(source, /__\('Connected'\)|role="status"|type="checkbox"|role="switch"/u);
});
