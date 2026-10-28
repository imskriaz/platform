import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./FormWorkspaceHeader.tsx', import.meta.url), 'utf8');
const nativeHeader = source.slice(0, source.indexOf('export function toolbarItemClass'));

test('shared Forms header supplies native Radix Theme context without overriding component geometry', () => {
  assert.match(nativeHeader, /from '@radix-ui\/themes'/u);
  assert.match(nativeHeader, /<Theme asChild>/u);
  assert.match(nativeHeader, /<Flex asChild minHeight="0"/u);
  assert.match(nativeHeader, /<TextField\.Root type="search"/u);
  assert.match(nativeHeader, /<TextField\.Slot>/u);
  assert.match(nativeHeader, /<Popover\.Root open=\{open\}/u);
  for (const classes of nativeHeader.matchAll(/className="([^"]*)"/gu)) {
    assert.doesNotMatch(classes[1]!, /(?:^|\s)(?:rounded-|border-|bg-|h-|min-h-|text-\[)/u);
  }
  assert.doesNotMatch(nativeHeader, /\b(?:size|radius|color)="/u);
  assert.match(source, /export function toolbarItemClass\(active: boolean\)/u);
});
