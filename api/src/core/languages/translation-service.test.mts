import test from 'node:test';
import assert from 'node:assert/strict';
import { TranslationService } from './translation-service.ts';

const tenant = { network_id: '1', site_id: '2' } as any;
test('translation service returns explicit fallback when override is absent', async () => {
  const service = new TranslationService(async (_ctx, fn) => fn({ query: async () => ({ rows: [] }) } as any));
  assert.deepEqual(await service.get(tenant, 'site.setting', 'title', 'bn', { title: 'Hello' }), { object_type: 'site.setting', object_id: 'title', locale: 'bn', fields: { title: 'Hello' }, state: 'fallback' });
});

test('translation service rejects malformed targets before database access', async () => {
  const service = new TranslationService(async () => { throw new Error('database called'); });
  await assert.rejects(() => service.get(tenant, 'Bad Type', '1', 'bn', {}), /Invalid translation target/);
});
