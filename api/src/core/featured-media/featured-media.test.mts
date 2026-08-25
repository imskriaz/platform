import assert from 'node:assert/strict';
import test from 'node:test';
import type { TenantContext } from '../tenancy/resolver.ts';
import { FeaturedMediaUnsupportedError } from './errors.ts';
import { DefaultFeaturedMediaService } from './service.ts';
import type {
  FeaturedMedia,
  FeaturedMediaAuthorization,
  FeaturedMediaPostTypeCatalog,
  FeaturedMediaRepository,
} from './types.ts';

const tenant = {
  network_id: '2',
  site_id: '20',
} as TenantContext;

test('authorizes against the registered post type before persisting normalized media', async () => {
  let savedCaption = '';
  const expected = featuredMedia();
  const repository = {
    postOwner: async () => ({ authorUserId: '7', postType: 'article' }),
    get: async () => expected,
    replace: async (_tenant, _postId, input, validateAssets) => {
      validateAssets(new Map([['4', { id: '4', mime_type: 'image/jpeg', alt_text: '' }]]));
      savedCaption = input.items[0]?.caption ?? '';
      return expected;
    },
    delete: async () => undefined,
  } satisfies FeaturedMediaRepository;
  const allowedActions: string[] = [];
  const authorization = {
    allowed: async (_actor, _scope, _capability, action) => {
      allowedActions.push(action);
      return action === 'edit_own';
    },
  } satisfies FeaturedMediaAuthorization;
  const service = new DefaultFeaturedMediaService(repository, catalog(['thumbnail']), authorization);

  assert.equal(await service.replace(tenant, { userId: '7' }, '9', {
    revision: null,
    presentation_mode: 'single',
    items: [{ asset_id: '4', poster_asset_id: null, caption: ' Cover ', focal_point: null }],
  }), expected);
  assert.equal(savedCaption, 'Cover');
  assert.deepEqual(allowedActions, ['edit_own', 'edit_others']);
});

test('fails closed when the registered post type does not support featured media', async () => {
  const repository = {
    postOwner: async () => ({ authorUserId: '7', postType: 'article' }),
    get: async () => null,
    replace: async () => featuredMedia(),
    delete: async () => undefined,
  } satisfies FeaturedMediaRepository;
  const service = new DefaultFeaturedMediaService(
    repository,
    catalog([]),
    { allowed: async () => true },
  );
  await assert.rejects(() => service.get(tenant, { userId: '7' }, '9'), FeaturedMediaUnsupportedError);
});

function catalog(editorFeatures: string[]): FeaturedMediaPostTypeCatalog {
  return {
    types: () => [{
      key: 'article',
      capability_key: 'core.posts',
      editor_features: editorFeatures,
    }] as never,
  };
}

function featuredMedia(): FeaturedMedia {
  return {
    post_id: '9',
    presentation_mode: 'single',
    items: [],
    revision: 'r'.repeat(43),
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };
}
