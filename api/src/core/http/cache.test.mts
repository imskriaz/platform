import assert from 'node:assert/strict';
import test from 'node:test';
import { cacheControl, conditionalResponse, revisionEtag } from './cache.ts';

test('derives stable opaque ETags from bounded revisions', () => {
  assert.equal(revisionEtag('revision-1'), revisionEtag('revision-1'));
  assert.notEqual(revisionEtag('revision-1'), revisionEtag('revision-2'));
  assert.equal(cacheControl({ maxAgeSeconds: 60, shared: true, staleWhileRevalidateSeconds: 30 }), 'public, max-age=60, must-revalidate, stale-while-revalidate=30');
});

test('returns 304 for matching strong or weak validators and preserves cache headers', async () => {
  const request = new Request('https://site.test/api', { headers: { 'if-none-match': `W/${revisionEtag('r1')}` } });
  const response = conditionalResponse(request, new Response('{"ok":true}', { status: 200 }), 'r1', { maxAgeSeconds: 10 });
  assert.equal(response.status, 304);
  assert.equal(response.headers.get('etag'), revisionEtag('r1'));
  assert.equal(response.headers.get('cache-control'), 'private, max-age=10, must-revalidate');
  assert.equal(await response.text(), '');
});

test('does not convert non-GET requests or stale validators to 304', async () => {
  const stale = new Request('https://site.test/api', { headers: { 'if-none-match': revisionEtag('old') } });
  const response = conditionalResponse(stale, new Response('ok'), 'new', { maxAgeSeconds: 0 });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'ok');
  const post = new Request('https://site.test/api', { method: 'POST', headers: { 'if-none-match': revisionEtag('new') } });
  assert.equal(conditionalResponse(post, new Response('ok'), 'new', { maxAgeSeconds: 0 }).status, 200);
});

