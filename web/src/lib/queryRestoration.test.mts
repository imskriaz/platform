import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IsRestoringProvider, QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';

test('initial restoration preserves idle uncached text and existing localized cache without fetching', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let calls = 0;
  client.setQueryData(['catalog'], 'বাংলা');
  function Content() {
    const missing = useQuery({ queryKey: ['workspace'], queryFn: async () => { calls += 1; return 'loaded'; } });
    const catalog = useQuery({ queryKey: ['catalog'], queryFn: async () => 'English' });
    return createElement('p', null, `${missing.isLoading ? 'Loading' : 'Idle'}:${catalog.data}`);
  }
  try {
    const tree = createElement(QueryClientProvider, { client, children: createElement(IsRestoringProvider, { value: true, children: createElement(Content) }) });
    assert.equal(renderToStaticMarkup(tree), '<p>Idle:বাংলা</p>');
    assert.equal(calls, 0);
  } finally { client.clear(); }
});
