import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createTemplateRegistry } from './theme-template.ts';

test('renders escaped variables, registered helpers, conditions, loops, partials, layouts, and React slots', () => {
  const registry = createTemplateRegistry({
    templates: {
      layout: '<main class="shell">@yield(\'content\')</main>',
      badge: '<small>{{ upper(label) }}</small>',
      page: `@extends('layout')
        @section('content')
          <h1>{{ title }}</h1>
          @if(showItems)
            <ol>@foreach(items as item)<li>{{ loop.iteration }}. {{ item }}</li>@endforeach</ol>
          @else
            <p>Nothing to show.</p>
          @endif
          @include('badge')
          @slot('action')
        @endsection`,
    },
    helpers: { upper: (value) => String(value ?? '').toUpperCase() },
    slots: { action: 'required' },
  });

  const output = renderToStaticMarkup(registry.render('page', {
    data: { title: '<Members>', showItems: true, items: ['One', 'Two'], label: 'new' },
    slots: { action: createElement('a', { href: '/join' }, 'Join') },
  }));

  assert.match(output, /^<main class="shell">/u);
  assert.match(output, /<h1>&lt;Members&gt;<\/h1>/u);
  assert.match(output, /<li>1\. One<\/li><li>2\. Two<\/li>/u);
  assert.match(output, /<small>NEW<\/small>/u);
  assert.match(output, /<a href="\/join">Join<\/a>/u);
  assert.deepEqual(registry.names(), ['layout', 'badge', 'page']);
  assert.throws(() => registry.render('page', { data: { title: 'x', showItems: false, items: [], label: 'x' } }), /Required template slot action/u);
});

test('keeps templates data-only and validates references, markup, helpers, and bounds', () => {
  assert.throws(() => createTemplateRegistry({ templates: { page: '<script>bad</script>' } }), /tag script is not allowed/u);
  assert.throws(() => createTemplateRegistry({ templates: { page: '<div onclick="bad">Bad</div>' } }), /attribute onclick is not allowed/u);
  assert.throws(() => createTemplateRegistry({ templates: { page: '<div title="{{ value }}">Bad</div>' } }), /inside HTML tags/u);
  assert.throws(() => createTemplateRegistry({ templates: { page: '{{ missing(value) }}' } }), /not registered/u);
  assert.throws(() => createTemplateRegistry({ templates: { one: "@include('two')", two: "@include('one')" } }), /cycle/u);

  const bounded = createTemplateRegistry({ templates: { page: '@foreach(items as item)<span>{{ item }}</span>@endforeach' } });
  assert.throws(() => bounded.render('page', { data: { items: Array.from({ length: 101 }, (_, index) => index) } }), /exceeds 100 items/u);

  const helper = createTemplateRegistry({ templates: { page: '{{ invalid() }}' }, helpers: { invalid: () => ({ unsafe: true } as never) } });
  assert.throws(() => helper.render('page'), /must be a primitive/u);
  assert.throws(() => createTemplateRegistry({ templates: { page: '<div>@slot(\'unknown\')</div>' } }), /undeclared slot unknown/u);
  const nestedDirective = createTemplateRegistry({ templates: { page: '@if(ok())<p>ok</p>@endif' }, helpers: { ok: () => true } });
  assert.match(renderToStaticMarkup(nestedDirective.render('page')), /<p>ok<\/p>/u);
  assert.throws(() => createTemplateRegistry({ templates: { page: '@if(ok)A @else B @else C @endif' } }), /only one @else/u);
  assert.throws(() => createTemplateRegistry({ templates: { layout: '<main>@yield(\'content\')</main>', page: '@extends(\'layout\') @section(\'missing\')x@endsection' } }), /does not yield/u);
  assert.throws(() => createTemplateRegistry({ templates: { page: '<div>'.repeat(129) + '</div>'.repeat(129) } }), /depth limit/u);
  assert.throws(() => createTemplateRegistry({ templates: { page: '{{ value }}' } }).render('page', { data: { value: Number.NaN } }), /must be a primitive/u);
});
