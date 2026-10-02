import assert from 'node:assert/strict';
import test from 'node:test';
import * as HostReact from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Input as HostInput, Textarea as HostTextarea } from '@platform/ui';
import { React, Input, Textarea, Stack, FieldLabel, ResultList } from './v1.ts';

test('versioned SDK preserves the host React and semantic primitive identities', () => {
  assert.equal(React.createElement, HostReact.createElement);
  assert.equal(React.useState, HostReact.useState);
  assert.equal(React.useEffect, HostReact.useEffect);
  assert.equal(Input, HostInput); assert.equal(Textarea, HostTextarea);
});

test('SDK layouts render accessible associated fields and escaped scalar results', () => {
  const html = renderToStaticMarkup(React.createElement(Stack, { children: [
    React.createElement(FieldLabel, { key: 'field', controlId: 'text', label: 'Text', children: React.createElement(Textarea, { id: 'text' }) }),
    React.createElement(ResultList, { key: 'result', items: [{ key: 'value', label: '<script>Label</script>', value: '<img onerror=run()>' }] }),
  ] }));
  assert.match(html, /for="text"/u); assert.match(html, /id="text"/u);
  assert.match(html, /aria-live="polite"/u);
  assert.match(html, /&lt;script&gt;Label&lt;\/script&gt;/u);
  assert.match(html, /&lt;img onerror=run\(\)&gt;/u);
});
