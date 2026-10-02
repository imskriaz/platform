import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLiveChange } from './live-events.ts';

test('live change envelopes validate tenant/user scope and discard business payload', () => {
  assert.deepEqual(parseLiveChange(JSON.stringify({ topic: 'notifications', userId: '1', networkId: '2', siteId: null, body: 'private' })), { topic: 'notifications', userId: '1', networkId: '2', siteId: null });
  assert.deepEqual(parseLiveChange('{"topic":"authorization","userId":"1"}'), { topic: 'authorization', userId: '1' });
  assert.deepEqual(parseLiveChange('{"topic":"scope","networkId":"2","siteId":null}'), { topic: 'scope', networkId: '2', siteId: null });
  assert.equal(parseLiveChange('{"topic":"scope","networkId":"2"}'), undefined);
  assert.deepEqual(parseLiveChange('{"topic":"extensions","private":"ignored"}'), { topic: 'extensions' });
  for (const topic of ['presentation', 'content']) {
    assert.deepEqual(parseLiveChange(JSON.stringify({ topic, networkId: '2', siteId: '3', body: 'private' })), { topic, networkId: '2', siteId: '3' });
    assert.equal(parseLiveChange(JSON.stringify({ topic, networkId: '2', siteId: '0' })), undefined);
    assert.equal(parseLiveChange(JSON.stringify({ topic, networkId: '2' })), undefined);
  }
  assert.deepEqual(parseLiveChange('{"topic":"content-source","networkId":"2","siteId":"3","postId":"4","title":"private"}'),
    { topic: 'content-source', networkId: '2', siteId: '3', postId: '4' });
  assert.deepEqual(parseLiveChange('{"topic":"content-source","networkId":"2","siteId":"3","postId":null}'),
    { topic: 'content-source', networkId: '2', siteId: '3', postId: null });
  assert.equal(parseLiveChange('{"topic":"content-source","networkId":"2","siteId":"3"}'), undefined);
  assert.deepEqual(parseLiveChange('{"topic":"topology","private":"ignored"}'), { topic: 'topology' });
  assert.equal(parseLiveChange('{"topic":"content-source","networkId":"2","siteId":null}'), undefined);
  for (const value of ['{}', '[]', 'bad', '{"topic":"notifications","userId":"1"}', '{"topic":"authorization","userId":"0"}', 'x'.repeat(1025)]) assert.equal(parseLiveChange(value), undefined);
});
