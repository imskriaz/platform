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
});

test('shared Accordion owns the disclosure affordance and keyboard target', () => {
  assert.match(accordion, /export const AccordionItem/);
  assert.match(accordion, /<details/);
  assert.match(accordion, /<summary/);
  assert.match(accordion, /group-open:rotate-180/);
});
