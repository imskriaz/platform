import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const tabs = await readFile(new URL('./tabs.tsx', import.meta.url), 'utf8');
const accordion = await readFile(new URL('./accordion.tsx', import.meta.url), 'utf8');

test('shared Tabs owns the complete accessible tab contract', () => {
  assert.match(tabs, /export function Tabs/);
  assert.match(tabs, /role="tablist"/);
  assert.match(tabs, /role="tab"/);
  assert.match(tabs, /role="tabpanel"/);
  assert.match(tabs, /ArrowRight/);
  assert.match(tabs, /ArrowLeft/);
  assert.match(tabs, /aria-controls/);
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
});

test('filled Button and Badge variants keep strong surfaces separate from readable text accents', async () => {
  const primitives = await readFile(new URL('./primitives.tsx', import.meta.url), 'utf8');
  assert.match(primitives, /bg-\[var\(--accent-strong,[^)]+\)\] text-\[var\(--on-accent/u);
  assert.match(primitives, /bg-\[var\(--danger-strong,[^)]+\)\] text-\[var\(--on-danger/u);
  assert.match(primitives, /hover:bg-\[var\(--accent-strong/u);
  assert.match(primitives, /hover:bg-\[var\(--danger-strong/u);
  assert.doesNotMatch(primitives, /bg-\[var\(--(?:accent|danger),/u);
  assert.match(primitives, /link: 'text-\[var\(--link/u);
});
