import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import test from 'node:test';
import { validatePostResponse, createPostResponseValidator, ContractValidationError, POST_VALIDATOR_LOAD_TIMEOUT_MS } from './contract-validation.ts';

const post = { id: '11', network_id: '7', site_id: '9', parent_post_id: null, menu_order: 0, author_user_id: '2',
  author_display_name: 'Editor', comment_count: 0, post_type: 'page', locale: 'en', permalink_path: '/?p=11',
  translation_group_id: '11', translations: [], title: 'Saved Page', slug: 'saved-page', body_markdown: '',
  category_term_ids: [], category_terms: [], tag_term_ids: [], tag_terms: [], distribution_site_ids: [],
  status: 'draft', visibility: 'public', created_at: '2026-10-13T00:00:00Z', updated_at: '2026-10-13T00:00:00Z', revision: 'a'.repeat(43) };

test('Post receipts reject partial, malformed and foreign data before a cache or editor can accept them', async () => {
  await validatePostResponse(post, '11');
  for (const value of [null, {id: '11', revision: post.revision}, {...post, translations: undefined},
    {...post, category_term_ids: null}, {...post, revision: 'bad'}, {...post, id: '12'}, {...post, comment_count: Number.MAX_SAFE_INTEGER + 1}]) {
    await assert.rejects(validatePostResponse(value, '11'), ContractValidationError);
  }
  const aborted = new AbortController(); aborted.abort(new Error('Owner changed'));
  await assert.rejects(validatePostResponse(post, '11', aborted.signal), /Owner changed/u);
});

type ValidatorModule = { schema_Post: (value: unknown) => boolean };
const validModule: ValidatorModule = { schema_Post: () => true };
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((accept, fail) => { resolve = accept; reject = fail; });
  return { promise, resolve, reject };
}
const responseError = (keyword: string) => (error: unknown) => error instanceof ContractValidationError
  && error.kind === 'response' && error.keyword === keyword;

test('cancelled or oversized Post receipts do not start a validator import', async () => {
  let imports = 0;
  const validate = createPostResponseValidator(async () => { imports++; return validModule; });
  const caller = new AbortController(); const reason = new Error('Post owner changed'); caller.abort(reason);
  await assert.rejects(validate(post, '11', caller.signal), (error: unknown) => error === reason);
  await assert.rejects(validate({ ...post, body_markdown: 'x'.repeat(3 * 1024 * 1024) }), responseError('resource_limit'));
  assert.equal(imports, 0); assert.equal(getEventListeners(caller.signal, 'abort').length, 0);
});

test('one caller cancels promptly during a shared import without cancelling another receipt or its retry', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const cleanup = context.mock.method(globalThis, 'clearTimeout');
  const module = deferred<ValidatorModule>(); const started = deferred<void>(); let imports = 0;
  const validate = createPostResponseValidator(() => { imports++; started.resolve(); return module.promise; });
  const cancelled = new AbortController(); const survivor = new AbortController(); const reason = new Error('Newer Post owns the editor');
  const pending = validate(post, '11', cancelled.signal);
  const success = validate(post, '11', survivor.signal);
  await started.promise;
  assert.equal(imports, 1); assert.equal(getEventListeners(cancelled.signal, 'abort').length, 1);
  cancelled.abort(reason);
  await assert.rejects(pending, (error: unknown) => error === reason);
  assert.equal(getEventListeners(cancelled.signal, 'abort').length, 0);
  module.resolve(validModule); await success;
  assert.equal(getEventListeners(survivor.signal, 'abort').length, 0);
  assert.equal(cleanup.mock.callCount(), 1, 'The shared deadline ends with successful loading.');
  await validate(post, '11'); assert.equal(imports, 1, 'A cancelled waiter does not discard the loaded validator.');
});

test('stalled shared imports expire, release listeners and retry without accepting an old completion', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const cleanup = context.mock.method(globalThis, 'clearTimeout');
  const first = deferred<ValidatorModule>(); const next = deferred<ValidatorModule>();
  let imports = 0; let oldValidations = 0; let nextValidations = 0;
  const validate = createPostResponseValidator(() => ++imports === 1 ? first.promise : next.promise);
  const callers = [new AbortController(), new AbortController()];
  const failures = callers.map((caller) => assert.rejects(validate(post, '11', caller.signal), responseError('validator_timeout')));
  await Promise.resolve(); assert.equal(imports, 1);
  context.mock.timers.tick(POST_VALIDATOR_LOAD_TIMEOUT_MS);
  await Promise.all(failures);
  assert.equal(cleanup.mock.callCount(), 1);
  assert.ok(callers.every((caller) => getEventListeners(caller.signal, 'abort').length === 0));
  const retry = validate(post, '11'); await Promise.resolve(); assert.equal(imports, 2);
  first.resolve({ schema_Post: () => { oldValidations++; return true; } });
  await Promise.resolve();
  const joined = validate(post, '11');
  next.resolve({ schema_Post: () => { nextValidations++; return true; } });
  await Promise.all([retry, joined]);
  assert.equal(imports, 2); assert.equal(oldValidations, 0); assert.equal(nextValidations, 2);
  assert.equal(cleanup.mock.callCount(), 2);
});

test('chunk failures and malformed modules expose owning response errors and permit explicit retry', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const cleanup = context.mock.method(globalThis, 'clearTimeout');
  for (const failure of [() => { throw new Error('Private chunk diagnostic'); },
    async () => Promise.reject(new TypeError('Offline chunk failed')),
    async () => null as unknown as ValidatorModule,
    async () => ({ schema_Post: null }) as unknown as ValidatorModule]) {
    let imports = 0; const caller = new AbortController();
    const validate = createPostResponseValidator(() => ++imports === 1 ? failure() : Promise.resolve(validModule));
    const pending = validate(post, '11', caller.signal); const duplicate = validate(post, '11');
    await Promise.all([pending, duplicate].map((result) => assert.rejects(result, (error: unknown) => {
      assert.ok(responseError('validator_load')(error));
      assert.equal((error as Error).message, 'The response does not match its API contract.');
      return true;
    })));
    assert.equal(imports, 1); assert.equal(getEventListeners(caller.signal, 'abort').length, 0);
    await validate(post, '11'); assert.equal(imports, 2);
  }
  assert.equal(cleanup.mock.callCount(), 8, 'Every failed and recovered load clears its timer.');
});

test('sole-waiter cancellation observes late import failure and leaves a fresh retry available', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const module = deferred<ValidatorModule>(); let imports = 0;
  const validate = createPostResponseValidator(() => ++imports === 1 ? module.promise : Promise.resolve(validModule));
  const caller = new AbortController(); const pending = validate(post, '11', caller.signal);
  await Promise.resolve(); caller.abort();
  await assert.rejects(pending, (error: unknown) => error === caller.signal.reason);
  assert.equal(getEventListeners(caller.signal, 'abort').length, 0);
  module.reject(new Error('Late chunk failure'));
  // Flush import rejection and its shared-cache cleanup before explicitly retrying.
  await new Promise<void>((resolve) => setImmediate(resolve));
  await validate(post, '11'); assert.equal(imports, 2);
});

test('cancellation during loaded schema validation cannot produce an accepted receipt', async () => {
  const caller = new AbortController(); const reason = new Error('Post changed before validation finished');
  const validate = createPostResponseValidator(async () => ({ schema_Post: () => { caller.abort(reason); return true; } }));
  await assert.rejects(validate(post, '11', caller.signal), (error: unknown) => error === reason);
  assert.equal(getEventListeners(caller.signal, 'abort').length, 0);
});
