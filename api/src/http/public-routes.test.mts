import { FormReceiptUnavailableError, FormSubmissionNotFoundError } from '@platform/forms/server/errors';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PublicBlockTree } from '@platform/api-client';
import { publicPresentationRevision, routePublicOperation, type PublicRouteServices } from './public-routes.ts';
import { revisionEtag } from '../core/http/cache.ts';
import { MemberProfileProjectionError, ProfileInactiveError } from '../plugins/profile/index.ts';
import { DEFAULT_LANGUAGE_TEXT_DOMAIN } from '@platform/extensions';
import { LanguageCatalogService } from '../core/languages/catalog-service.ts';

const tenant = {
  network_id: '1',
  network_name: 'Network',
  site_id: '2',
  site_name: 'Site',
  site_icon_url: null,
  url: 'http://site.localhost:3000',
  scope: 'site' as const,
  status: 'public' as const,
  origin: 'http://site.localhost:3000',
  path_prefix: '/',
};

function services(authenticated = true): PublicRouteServices {
  const principal = {
    id: '7',
    email: 'member@example.com',
    display_name: 'Member',
    platform_admin: false,
    network_member: true,
  };
  return {
    authentication: {
      session: async () => authenticated
        ? { authenticated: true, user: principal }
        : { authenticated: false },
    },
    authorization: { allowed: async () => true },
    profileActivation: { assertActive: async () => undefined },
    profileDirectory: { list: async () => ({ items: [], page: { limit: 100, offset: 0, total: 0 } }) },
    profileMember: { get: async () => ({ id: '1', network_id: '1', display_name: 'Member', member_slug: 'member', fields: [] }) },
    profileValues: {
      source: async () => { throw new Error('Profile source service not configured for this fixture.'); },
      get: async () => ({ schema: { context_key: 'profile', schema_key: 'default', revision: 'A'.repeat(43), groups: [] }, answers: [], revision: 'A'.repeat(43) }),
      replace: async () => ({ schema: { context_key: 'profile', schema_key: 'default', revision: 'A'.repeat(43), groups: [] }, answers: [], revision: 'A'.repeat(43) }),
      export: async () => ({ profile: { schema: { context_key: 'profile', schema_key: 'default', revision: 'A'.repeat(43), groups: [] }, answers: [], revision: 'A'.repeat(43) }, exported_at: '2026-09-02T00:00:00.000Z' }),
      erase: async () => ({ erased_field_count: 0, revision: 'A'.repeat(43) }),
    },
    profileConnections: {
      list: async () => ({ items: [], page: { limit: 30, offset: 0, total: 0 } }),
      request: async () => connection(),
      update: async () => connection(),
      remove: async () => connection(),
    },
    networks: { list: async () => ({ items: [], page: { limit: 100, offset: 0, total: 0 } }) },
    fields: { list: async () => ({ items: [], page: { limit: 100, offset: 0, total: 0 } }) },
    posts: { listPublished: async () => ({ items: [], page: { limit: 50, offset: 0, total: 0 } }) },
    languages: { list: async () => [] },
    languageCatalogs: { get: async (_tenant, locale, text_domain = DEFAULT_LANGUAGE_TEXT_DOMAIN) => ({ locale, text_domain, plural_forms: 'nplurals=2; plural=(n != 1);', messages: {} }) },
    settings: { getPresentation: async () => ({ tagline: '', homepage_mode: 'latest_posts', homepage_post_id: null, homepage_post: null, cover_asset_id: null, cover_url: null, posts_post_id: null, posts_post: null, privacy_policy_post_id: null, privacy_policy_post: null, posts_per_page: 10, archive_bases: { category: 'category', tag: 'tag', author: 'author', search: 'search' }, navigation_items: [], widgets: [], active_plugin_keys: [], revision: 'A'.repeat(43) }) },
    notifications: {
      list: async () => ({
        items: [],
        next_before_id: null,
        unread_count: 0,
        unread_overflow: false,
        unread_through_id: null,
      }),
      updateState: async (_tenant, _principal, notificationId, input) => ({
        id: notificationId,
        site_id: null,
        title: 'Welcome',
        body: 'Your notification center is ready.',
        action_path: null,
        status: input.status,
        read_at: input.status === 'read' ? '2026-08-21T00:00:00.000Z' : null,
        archived_at: input.status === 'archived' ? '2026-08-21T00:00:00.000Z' : null,
        created_at: '2026-08-21T00:00:00.000Z',
        revision: '2026-08-21T00:00:01.000Z',
      }),
      markAllRead: async () => ({ updated_count: 1 }),
    },
    forms: {
      source: async () => { throw new Error('Forms source service not configured for this fixture.'); },
      deleteOwnDraft: async () => { throw new Error('Owner draft deletion not configured for this fixture.'); },
      uploadAttachment: async () => { throw new Error('Attachment service not configured.'); },
      getAttachment: async () => { throw new Error('Attachment service not configured.'); },
      discardAttachment: async () => { throw new Error('Attachment service not configured.'); },
      attachmentContent: async () => { throw new Error('Attachment service not configured.'); },
      saveDraft: async () => { throw new Error('Draft service not configured for this fixture.'); },
      getReceipt: async (_scope,_actor,id,key) => ({form_id:id,submission_key:String(key),submitted_at:'2026-08-22T00:00:00.000Z',replayed:true,confirmation:{type:'message',message:'Frozen receipt'}}),
      getDraft: async () => { throw new Error('Draft service not configured for this fixture.'); },
      getPublished: async () => ({
        id: '11',
        name: 'Registration',
        view_count: 0,
        status: 'published',
        description: '',
      submit_label: 'Submit',
      opens_at: null,
      closes_at: null,
      response_limit: null,
      availability: 'open',
        confirmation_message: 'Response received.',
        submission_count: 0,
        created_at: '2026-08-22T00:00:00.000Z',
        updated_at: '2026-08-22T00:00:00.000Z',
        revision: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        schema: {
          context_key: 'form',
          schema_key: 'registration',
          revision: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          groups: [],
        },
      }),
      submit: async (_tenant, _actor, _slug, submissionKey) => ({
        form_id: '11',
        submission_key: String(submissionKey),
        submitted_at: '2026-08-22T00:00:00.000Z',
        confirmation: { type: 'message', message: 'Received.' }, replayed: false,
      }),
    },
    blocks: {
      types: async () => ({ items: [] }),
      getPublic: async (_tenant, postId) => ({ post_id: postId, content_mode: 'blocks', blocks: [], revision: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }),
    },
    comments: {
      listApproved: async (_tenant, _postId, _viewer, input) => ({ items: [], page: { limit: input.limit, total: 0 } }),
      listApprovedUpdates: async (_tenant, _postId, _viewer, input) => ({ items: [], page: { limit: input.limit, total: 0 } }),
      submit: async () => comment(),
      edit: async () => comment(),
      setReaction: async () => comment(),
      setSubscription: async (_tenant, _actor, _roleActor, _postId, input) => ({ subscribed: input.subscribed }),
    },
  };
}

function comment() {
  return {
    id: '3', post_id: '2', post_type: 'post', parent_comment_id: null, author_user_id: '7',
    author_display_name: 'Member', attachment_asset_id: null, attachment_content_url: null,
    body_markdown: 'Comment', status: 'pending' as const, reaction_counts: {}, viewer_reaction: null,
    reply_count: 0, created_at: '2026-08-25T00:00:00.000Z', updated_at: '2026-08-25T00:00:00.000Z',
    edited_at: null, revision: 'A'.repeat(43), status_before_trash: null, moderated_by_user_id: null,
    moderated_at: null, edited_by_user_id: null, meta: [],
  };
}

function connection() {
  return {
    id: '3', network_id: '1', requester_user_id: '7', addressee_user_id: '8',
    requester_display_name: 'Member', addressee_display_name: 'Other', status: 'pending' as const,
    revision: 'A'.repeat(43), updated_at: '2026-09-02T00:00:00.000Z',
  };
}

test('routes public resources through generated shapes and strict queries', async () => {
  const resourceCases = [
    ['listMembers', '/members?limit=2', 200],
    ['getMyProfileFields', '/members/me/fields', 200],
    ['exportMyProfileData', '/members/me/profile-data', 200],
    ['listMyConnections', '/members/me/connections?status=pending&limit=2&offset=0', 200],
    ['listAccessibleNetworks', '/networks?offset=1', 200],
    ['listFieldGroups', '/fields?limit=2', 200],
    ['listPosts', '/posts?limit=2', 200],
    ['listBlockTypes', '/blocks/types', 200],
    ['getPublicPostBlocks', '/posts/12/blocks', 200],
    ['listActiveLanguages', '/languages', 200],
    ['getSitePresentation', '/presentation', 200],
    ['listNotifications', '/notifications?status=unread&limit=5', 200],
  ] as const;
  for (const [operation, path, status] of resourceCases) {
    const response = await routePublicOperation(
      operation,
      new Request(`http://site.localhost${path}`),
      tenant,
      services(),
    );
    assert.equal(response.status, status, operation);
  }
  const invalid = await routePublicOperation(
    'listFieldGroups',
    new Request('http://site.localhost/fields?limit=01'),
    tenant,
    services(),
  );
  assert.equal(invalid.status, 400);
});

test('Language catalog route isolates owner domains and rejects malformed or duplicated selection', async () => {
  const runtime = services();
  runtime.languageCatalogs = new LanguageCatalogService({ list: async () => [{ locale: 'bn' }] as never }, {
    catalog: async (locale, domain = DEFAULT_LANGUAGE_TEXT_DOMAIN) => domain === 'missing' ? undefined
      : { locale, text_domain: domain, plural_forms: 'nplurals=2; plural=(n != 1);', messages: {} },
  });
  const get = (query: string) => routePublicOperation('getLanguageCatalog',
    new Request(`http://site.localhost/api/v1/languages/bn/catalog${query}`), tenant, runtime, { locale: 'bn' });
  assert.equal((await (await get('?text_domain=text-analysis')).json()).text_domain, 'text-analysis');
  assert.equal((await (await get('')).json()).text_domain, DEFAULT_LANGUAGE_TEXT_DOMAIN);
  for (const query of ['?text_domain=', '?text_domain=bad_domain', '?text_domain=one&text_domain=two', '?unknown=1']) {
    assert.equal((await get(query)).status, 400);
  }
  assert.equal((await get('?text_domain=missing')).status, 404);
});

test('validates Profile connection queries, bodies, and authentication at the route boundary', async () => {
  const runtime = services();
  assert.equal((await routePublicOperation(
    'listMyConnections',
    new Request('http://site.localhost/members/me/connections?status=unknown'),
    tenant,
    runtime,
  )).status, 400);
  assert.equal((await routePublicOperation(
    'listMyConnections',
    new Request('http://site.localhost/members/me/connections?limit=01'),
    tenant,
    runtime,
  )).status, 400);
  assert.equal((await routePublicOperation(
    'requestMemberConnection',
    new Request('http://site.localhost/members/8/connection?unexpected=1', { method: 'POST' }),
    tenant,
    runtime,
    { memberId: '8' },
  )).status, 400);
  assert.equal((await routePublicOperation(
    'requestMemberConnection',
    new Request('http://site.localhost/members/8/connection', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    }),
    tenant,
    runtime,
    { memberId: '8' },
  )).status, 400);
  assert.equal((await routePublicOperation(
    'listMyConnections',
    new Request('http://site.localhost/members/me/connections'),
    tenant,
    services(false),
  )).status, 401);
});

test('routes self Profile field reads and revision-safe updates through the Plugin service', async () => {
  const runtime = services();
  let received: unknown;
  runtime.profileValues = {
    source: async () => ({ revision: 'A'.repeat(43), choices: [], records: [], values: {} }),
    get: async () => ({ schema: { context_key: 'profile', schema_key: 'default', revision: 'A'.repeat(43), groups: [] }, answers: [], revision: 'A'.repeat(43) }),
    replace: async (_tenant, _actor, input) => {
      received = input;
      return { schema: { context_key: 'profile', schema_key: 'default', revision: 'A'.repeat(43), groups: [] }, answers: [], revision: 'B'.repeat(43) };
    },
    export: async () => ({ profile: { schema: { context_key: 'profile', schema_key: 'default', revision: 'A'.repeat(43), groups: [] }, answers: [], revision: 'A'.repeat(43) }, exported_at: '2026-09-02T00:00:00.000Z' }),
    erase: async () => ({ erased_field_count: 0, revision: 'A'.repeat(43) }),
  };
  const response = await routePublicOperation(
    'updateMyProfileFields',
    new Request('http://site.localhost/members/me/fields', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ revision: 'A'.repeat(43), answers: [] }),
    }),
    tenant,
    runtime,
  );
  assert.equal(response.status, 200);
  assert.deepEqual(received, { revision: 'A'.repeat(43), answers: [] });
  assert.equal((await routePublicOperation('getMyProfileFields', new Request('http://site.localhost/members/me/fields'), tenant, services(false))).status, 401);
  const erased = await routePublicOperation(
    'eraseMyProfileData',
    new Request('http://site.localhost/members/me/profile-data', {
      method: 'DELETE', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ revision: 'A'.repeat(43) }),
    }), tenant, runtime,
  );
  assert.equal(erased.status, 200);
});

test('requires the Profile capability action for self-value mutations', async () => {
  const runtime = services();
  runtime.authorization = { allowed: async (_actor, _scope, _capability, action) => action !== 'edit_own' };
  const response = await routePublicOperation(
    'updateMyProfileFields',
    new Request('http://site.localhost/members/me/fields', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ revision: 'A'.repeat(43), answers: [] }),
    }),
    tenant,
    runtime,
  );
  assert.equal(response.status, 403);
});

test('routes one bounded public archive selector to the post authority', async () => {
  const runtime = services();
  let received: unknown;
  runtime.posts = {
    listPublished: async (_tenant, input) => {
      received = input;
      return {
        items: [],
        page: { limit: 12, offset: 0, total: 0 },
        archive_context: { template: 'category', label: 'Platform news' },
      };
    },
  };

  const response = await routePublicOperation(
    'listPosts',
    new Request('http://site.localhost/posts?category=platform-news&locale=bn&limit=12'),
    tenant,
    runtime,
  );
  assert.equal(response.status, 200);
  assert.deepEqual(received, { category: 'platform-news', locale: 'bn', limit: 12, offset: 0 });
  assert.deepEqual((await response.json() as { archive_context?: unknown }).archive_context, { template: 'category', label: 'Platform news' });
});

test('uses canonical revisions for public conditional presentation and block reads', async () => {
  for (const [operation, path, pathParameters] of [
    ['getSitePresentation', '/presentation', {}],
    ['getPublicPostBlocks', '/posts/12/blocks', { postId: '12' }],
  ] as const) {
    const initial = await routePublicOperation(operation, new Request(`http://site.localhost${path}`), tenant, services(), pathParameters);
    const etag = initial.headers.get('etag')!;
    assert.equal(initial.status, 200);
    const response = await routePublicOperation(
      operation,
      new Request(`http://site.localhost${path}`, { headers: { 'If-None-Match': etag } }),
      tenant,
      services(),
      pathParameters,
    );
    assert.equal(response.status, 304, operation);
    assert.equal(response.headers.get('etag'), etag);
    assert.equal(response.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
    assert.equal(response.headers.get('vary'), 'Accept-Encoding');
  }
});

test('public block validators change with projected availability even when the stored revision is unchanged', async () => {
  const runtime = services();
  const block = { metadata: {}, client_id: 'callout', block_type: 'text-analysis.callout', parent_client_id: null, sort_order: 0, content: { text: 'Saved content' } };
  let tree: PublicBlockTree = { post_id: '12', content_mode: 'blocks', blocks: [block], revision: 'A'.repeat(43) };
  runtime.blocks.getPublic = async () => tree;
  const request = (etag?: string) => new Request('http://site.localhost/posts/12/blocks', { headers: etag ? { 'If-None-Match': etag } : {} });
  const enabled = await routePublicOperation('getPublicPostBlocks', request(), tenant, runtime, { postId: '12' });
  const enabledEtag = enabled.headers.get('etag')!;
  tree = { ...tree, blocks: [{ ...block, content: {} }] };
  const disabled = await routePublicOperation('getPublicPostBlocks', request(enabledEtag), tenant, runtime, { postId: '12' });
  assert.equal(disabled.status, 200);
  assert.notEqual(disabled.headers.get('etag'), enabledEtag);
  assert.deepEqual(await disabled.json(), tree);
  assert.equal((await routePublicOperation('getPublicPostBlocks', request(disabled.headers.get('etag')!), tenant, runtime, { postId: '12' })).status, 304);
  tree = { ...tree, blocks: [block] };
  const restored = await routePublicOperation('getPublicPostBlocks', request(disabled.headers.get('etag')!), tenant, runtime, { postId: '12' });
  assert.equal(restored.status, 200);
  assert.equal(restored.headers.get('etag'), enabledEtag);
  assert.deepEqual(await restored.json(), tree);
});

test('public presentation validators change with effective Plugin activation', () => {
  const revision = 'A'.repeat(43);
  assert.notEqual(
    publicPresentationRevision({ revision, active_plugin_keys: ['forms'] }),
    publicPresentationRevision({ revision, active_plugin_keys: [] }),
  );
  assert.equal(
    publicPresentationRevision({ revision, active_plugin_keys: ['profile', 'forms'] }),
    publicPresentationRevision({ revision, active_plugin_keys: ['forms', 'profile'] }),
  );
  const base = { revision, active_plugin_keys: ['forms'], homepage_post: { id: '7', title: 'Home', body_markdown: 'safe', template_key: 'singular' } };
  assert.notEqual(publicPresentationRevision(base), publicPresentationRevision({ ...base, homepage_post: { ...base.homepage_post, title: 'Private after selection' } }));
  assert.notEqual(publicPresentationRevision(base), publicPresentationRevision({ ...base, homepage_post: null }));
});

test('keeps revision validation private and immediately stale on private Sites', async () => {
  const response = await routePublicOperation(
    'getSitePresentation',
    new Request('http://site.localhost/presentation'),
    { ...tenant, status: 'private' as const },
    services(),
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, max-age=0, must-revalidate');
});

test('routes authenticated published Forms and keeps idempotency outside the JSON body', async () => {
  const published = await routePublicOperation(
    'getPublishedForm',
    new Request('http://site.localhost/forms/11'),
    tenant,
    services(),
    { formId: '11' },
  );
  assert.equal(published.status, 200);

  const submitted = await routePublicOperation(
    'submitForm',
    new Request('http://site.localhost/forms/11/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': '550e8400-e29b-41d4-a716-446655440000' },
      body: JSON.stringify({
        revision: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        answers: [{ field_key: 'name', value: 'Member' }],
        honeypot: '',
      }),
    }),
    tenant,
    services(),
    { formId: '11' },
  );
  assert.equal(submitted.status, 201);
  assert.equal((await submitted.json() as { submission_key: string }).submission_key, '550e8400-e29b-41d4-a716-446655440000');
});

test('routes bounded comment reads and authenticated submissions through the shared comment service', async () => {
  const listed = await routePublicOperation(
    'listPostComments',
    new Request('http://site.localhost/posts/2/comments?limit=10'),
    tenant,
    services(false),
    { postId: '2' },
  );
  assert.equal(listed.status, 200);

  const submitted = await routePublicOperation(
    'submitPostComment',
    new Request('http://site.localhost/posts/2/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        parent_comment_id: null,
        attachment_asset_id: null,
        body_markdown: 'A useful reply',
        idempotency_key: 'comment-request-1',
      }),
    }),
    tenant,
    services(),
    { postId: '2' },
  );
  assert.equal(submitted.status, 201);
});

test('routes strict notification state changes for the authenticated recipient', async () => {
  const updated = await routePublicOperation(
    'updateNotificationState',
    new Request('http://site.localhost/notifications/18/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'read', revision: '2026-08-21T00:00:00.000Z' }),
    }),
    tenant,
    services(),
    { notificationId: '18' },
  );
  assert.equal(updated.status, 200);
  assert.equal((await updated.json() as { status: string }).status, 'read');

  const invalid = await routePublicOperation(
    'markAllNotificationsRead',
    new Request('http://site.localhost/notifications/read-all', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ through_id: '0' }),
    }),
    tenant,
    services(),
  );
  assert.equal(invalid.status, 400);
});

test('requires authentication and capability only for the directory', async () => {
  const unauthenticated = await routePublicOperation(
    'listMembers',
    new Request('http://site.localhost/members'),
    tenant,
    services(false),
  );
  assert.equal(unauthenticated.status, 401);

  const denied = services();
  denied.authorization = { allowed: async (_actor, scope, capability, action) => {
    assert.deepEqual(scope, { scopeType: 'site', networkId: '1', siteId: '2' });
    assert.equal(capability, 'profile.profiles');
    assert.equal(action, 'view');
    return false;
  } };
  const forbidden = await routePublicOperation(
    'listMembers',
    new Request('http://site.localhost/members'),
    tenant,
    denied,
  );
  assert.equal(forbidden.status, 403);
});

test('routes an authenticated member profile through the Profile Plugin projection', async () => {
  const routed = services();
  routed.profileMember = { get: async (_tenant, actor, memberId) => ({
    id: memberId,
    network_id: '1',
    display_name: actor.userId === '7' ? 'Member' : 'Other',
    member_slug: 'member',
    fields: [{ field_key: 'bio', label: 'Biography', occurrence_path: [], value: 'Hello' }],
  }) };
  const response = await routePublicOperation(
    'getMemberProfile',
    new Request('http://site.localhost/members/9'),
    tenant,
    routed,
    { memberId: '9' },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    id: '9', network_id: '1', display_name: 'Member', member_slug: 'member',
    fields: [{ field_key: 'bio', label: 'Biography', occurrence_path: [], value: 'Hello' }],
  });

  const unexpectedQuery = await routePublicOperation(
    'getMemberProfile',
    new Request('http://site.localhost/members/9?include=private'),
    tenant,
    routed,
    { memberId: '9' },
  );
  assert.equal(unexpectedQuery.status, 400);
});

test('keeps member projection failures on the retryable server boundary', async () => {
  const failing = services();
  failing.profileMember = { get: async () => {
    throw new MemberProfileProjectionError();
  } };
  const originalError = console.error;
  console.error = () => undefined;
  try {
    const response = await routePublicOperation(
      'getMemberProfile',
      new Request('http://site.localhost/members/9'),
      tenant,
      failing,
      { memberId: '9' },
    );
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      error: { code: 'member_profile_unavailable', message: 'Member profiles are temporarily unavailable.' },
    });
  } finally {
    console.error = originalError;
  }
});

test('fails the member directory closed when the Profile Plugin is inactive', async () => {
  const inactive = services();
  inactive.profileActivation = { assertActive: async () => {
    throw new ProfileInactiveError();
  } };
  const response = await routePublicOperation(
    'listMembers',
    new Request('http://site.localhost/members'),
    tenant,
    inactive,
  );
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    error: { code: 'profile_not_found', message: 'Member profiles are not available for this Network.' },
  });
});

test('requires authentication for every resource on a private Site', async () => {
  const privateSite = { ...tenant, status: 'private' as const };
  const operations = [
    ['listFieldGroups', '/fields'],
    ['listPosts', '/posts'],
    ['listActiveLanguages', '/languages'],
  ] as const;

  for (const [operation, path] of operations) {
    const response = await routePublicOperation(
      operation,
      new Request(`http://site.localhost${path}`),
      privateSite,
      services(false),
    );
    assert.equal(response.status, 401, operation);
  }

  const authenticated = await routePublicOperation(
    'listPosts',
    new Request('http://site.localhost/posts'),
    privateSite,
    services(),
  );
  assert.equal(authenticated.status, 200);
});


test('draft routes require a member and transport token and optimistic version only in headers', async () => {
  const token = `${Date.now()}.550e8400-e29b-41d4-a716-446655440000`;
  let saved = 0;
  const draftServices = services();
  draftServices.forms.saveDraft = async (_scope,actor,id,key,input,version) => {
    saved++; assert.equal(actor.userId,'7'); assert.equal(id,'11'); assert.equal(key,token); assert.equal(version,'B'.repeat(43));
    assert.deepEqual(input,{revision:'A'.repeat(43),answers:[]});
    return {form_id:id,draft_key:token,version:'C'.repeat(43),revision:'A'.repeat(43),expires_at:new Date(Date.now()+86400000).toISOString(),saved_at:new Date().toISOString()};
  };
  const request = (body:unknown) => new Request('http://site.localhost/forms/11/draft',{method:'POST',headers:{'content-type':'application/json','X-Form-Draft-Token':token,'X-Form-Draft-Version':'B'.repeat(43)},body:JSON.stringify(body)});
  const payload={revision:'A'.repeat(43),answers:[]};
  assert.equal((await routePublicOperation('saveFormDraft',request(payload),tenant,draftServices,{formId:'11'})).status,200);
  assert.equal((await routePublicOperation('saveFormDraft',request({...payload,draft_key:token}),tenant,draftServices,{formId:'11'})).status,400);
  assert.equal((await routePublicOperation('saveFormDraft',request(payload),tenant,services(false),{formId:'11'})).status,401);
  assert.equal(saved,1);
});


test('owner receipt route requires authentication and returns immutable confirmation with no-store on every outcome', async()=>{
  const url='http://site.localhost/forms/11/receipts/550e8400-e29b-41d4-a716-446655440000';
  const path={formId:'11',submissionKey:'550e8400-e29b-41d4-a716-446655440000'};
  const request=()=>new Request(url);
  const anonymous=await routePublicOperation('getFormReceipt',request(),tenant,services(false),path);
  assert.equal(anonymous.status,401); assert.equal(anonymous.headers.get('cache-control'),'no-store');
  const receipt=await routePublicOperation('getFormReceipt',request(),tenant,services(),path);
  assert.equal(receipt.status,200); assert.equal(receipt.headers.get('cache-control'),'no-store');
  assert.deepEqual((await receipt.json()).confirmation,{type:'message',message:'Frozen receipt'});
  for(const [failure,status]of[[new FormSubmissionNotFoundError(),404],[new FormReceiptUnavailableError(),409]] as const){
    const scoped=services();scoped.forms.getReceipt=async()=>{throw failure;};
    const response=await routePublicOperation('getFormReceipt',request(),tenant,scoped,path);
    assert.equal(response.status,status); assert.equal(response.headers.get('cache-control'),'no-store');
  }
  assert.equal((await routePublicOperation('getFormReceipt',new Request(url+'?owner=other'),tenant,services(),path)).status,400);
});
