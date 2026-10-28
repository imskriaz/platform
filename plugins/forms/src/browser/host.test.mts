import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FormsHostProvider, useSiteBasePath, type FormsHost } from './host.tsx';

function Probe() { return createElement('span', null, useSiteBasePath()); }

test('Forms requires its explicit host and isolates nested host contexts', () => {
  assert.throws(() => renderToStaticMarkup(createElement(Probe)), /FormsHostProvider is required/u);
  const host = (basePath: string) => ({ useSiteBasePath: () => basePath }) as FormsHost;
  const tree = createElement(FormsHostProvider, { value: host('/first'), children: [
    createElement(Probe, { key: 'before' }),
    createElement(FormsHostProvider, { key: 'nested', value: host('/second'), children: createElement(Probe) }),
    createElement(Probe, { key: 'after' }),
  ] });
  assert.equal(renderToStaticMarkup(tree), '<span>/first</span><span>/second</span><span>/first</span>');
});
