import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const tabs = await readFile(new URL('./tabs.tsx', import.meta.url), 'utf8');
const accordion = await readFile(new URL('./accordion.tsx', import.meta.url), 'utf8');

test('shared Tabs delegates interaction semantics to Radix and owns semantic presentation', () => {
  assert.match(tabs, /export function Tabs/);
  assert.match(tabs, /from '@radix-ui\/react-tabs'/);
  for (const part of ['Root', 'List', 'Trigger', 'Content']) assert.match(tabs, new RegExp(`<TabsPrimitive\\.${part}\\b`, 'u'));
  assert.doesNotMatch(tabs, /querySelectorAll|\.click\(\)|tabTriggerId|safeId/u);
  assert.match(tabs, /data-\[state=active\]:border-\[var\(--link\)\]/u);
  assert.match(tabs, /min-h-11 min-w-11/u);
  assert.match(tabs, /overflow-x-auto overflow-y-hidden/);
  assert.match(tabs, /focus-visible:ring-2 focus-visible:ring-inset/);
  assert.doesNotMatch(tabs, /-mb-px/);
});

test('shared Accordion owns the disclosure affordance and keyboard target', () => {
  assert.match(accordion, /export const AccordionItem/);
  assert.match(accordion, /<details/);
  assert.match(accordion, /<summary/);
  assert.match(accordion, /group-open:rotate-180/);
});

test('shared Popover and block options scroll within the available collision boundary', async () => {
  const popover = await readFile(new URL('./popover.tsx', import.meta.url), 'utf8');
  const builder = await readFile(new URL('./page-builder.css', import.meta.url), 'utf8');
  assert.match(popover, /collisionPadding = 8/u);
  assert.match(popover, /collisionPadding=\{collisionPadding\}/u);
  assert.match(popover, /max-h-\[var\(--radix-popover-content-available-height,/u);
  assert.match(popover, /max-w-\[var\(--radix-popover-content-available-width,/u);
  assert.match(popover, /overflow-y-auto overscroll-contain/u);
  assert.match(builder, /\.platform-page-builder-options \{[^}]*max-height: min\(36rem, var\(--radix-popover-content-available-height,[^}]*overflow-y: auto; overscroll-behavior: contain/u);
  assert.doesNotMatch(builder, /\.platform-page-builder-panel-button\s*\{[^}]*border-radius:\s*0\b/u);
});

test('shared controls delegate treatment to Radix Themes instead of custom CVA skins', async () => {
  const primitives = await readFile(new URL('./primitives.tsx', import.meta.url), 'utf8');
  assert.match(primitives, /from '@radix-ui\/themes'/u);
  for (const component of ['RadixButton', 'RadixCard', 'TextField', 'RadixTextArea', 'RadixCheckbox', 'RadixBadge']) {
    assert.match(primitives, new RegExp(component, 'u'));
  }
  assert.doesNotMatch(primitives, /class-variance-authority|cva\(/u);
  assert.match(primitives, /variant === 'destructive' \? 'red'/u);
});
