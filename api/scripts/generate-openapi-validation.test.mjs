import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, rm, lstat, open, appendFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { load } from 'js-yaml';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { authValidationSelection, generateValidationArtifact, operationValidationSchemas, readValidationSource, MAX_VALIDATOR_ARTIFACT_BYTES, MAX_SCHEMA_SOURCE_BYTES } from './generate-openapi-validation.mjs';

const document = load(await readValidationSource(new URL('../openapi/openapi.yaml', import.meta.url)));

test('OpenAPI-derived standalone browser validators are deterministic, bounded and checked into source', async () => {
  const artifact = await generateValidationArtifact(document);
  assert.equal(artifact, await readFile(new URL('../../core/api-client/src/generated/validators.ts', import.meta.url), 'utf8'));
  assert.ok(Buffer.byteLength(artifact) <= MAX_VALIDATOR_ARTIFACT_BYTES);
  assert.doesNotMatch(artifact, /\beval\s*\(|\bnew Function\s*\(|\bfrom\s*["']ajv/u);
  const { schemas, operations, componentSchemas } = operationValidationSchemas(document);
  assert.equal(Object.keys(operations).length, 5);
  assert.equal(schemas.createAdminTerm_request.properties.body.$ref, '#/$defs/CreateAdminTerm');
  assert.equal(componentSchemas.ApiInfo, 'schema_ApiInfo');
  assert.equal(schemas.schema_ApiInfo.$ref, '#/$defs/ApiInfo');
});

test('session and admin authority validators remain deterministic and bounded in their owning artifact', async () => {
  const artifact = await generateValidationArtifact(document, authValidationSelection);
  assert.equal(artifact, await readFile(new URL('../../core/api-client/src/generated/auth-validators.ts', import.meta.url), 'utf8'));
  assert.ok(Buffer.byteLength(artifact) <= MAX_VALIDATOR_ARTIFACT_BYTES);
  const { operations, componentSchemas } = operationValidationSchemas(document, authValidationSelection);
  assert.equal(operations.getAuthSession.responses['200'], 'response_AuthSession');
  assert.equal(operations.getAdminEnvironment.responses['200'], 'response_AdminEnvironment');
  assert.equal(componentSchemas.AuthSession, 'schema_AuthSession');
  assert.equal(componentSchemas.AdminEnvironment, 'schema_AdminEnvironment');
});

test('generation rejects unknown keywords, missing references, nullable and missing family operations', async () => {
  const unknown = structuredClone(document); unknown.components.schemas.CreateAdminTerm.unsupportedValidationKeyword = true;
  await assert.rejects(() => generateValidationArtifact(unknown), /unknown keyword/u);
  const missingReference = structuredClone(document); missingReference.components.schemas.CreateAdminTerm.properties.name = { $ref: '#/components/schemas/MissingAuthority' };
  assert.throws(() => operationValidationSchemas(missingReference), /Unresolved/u);
  const nullable = structuredClone(document); nullable.components.schemas.CreateAdminTerm.properties.name.nullable = true;
  assert.throws(() => operationValidationSchemas(nullable), /nullable/u);
  const missingOperation = structuredClone(document); delete missingOperation.paths['/admin/terms'].post;
  assert.throws(() => operationValidationSchemas(missingOperation), /operation is missing/u);
});

test('lazy content validator derives the complete Post contract and stays within the per-artifact limit', async () => {
  const artifact = await generateValidationArtifact(document, { operationIds: [], schemaNames: ['Post'] });
  assert.equal(artifact, await readFile(new URL('../../core/api-client/src/generated/post-validators.ts', import.meta.url), 'utf8'));
  assert.ok(Buffer.byteLength(artifact) <= MAX_VALIDATOR_ARTIFACT_BYTES);
  const compiled = await import('data:text/javascript;base64,' + Buffer.from(artifact).toString('base64'));
  assert.equal(compiled.schema_Post({ id: '1', revision: 'a'.repeat(43) }), false);
});

test('Post Fields validator derives its complete response without expanding the shared core artifact', async () => {
  const artifact = await generateValidationArtifact(document, { operationIds: [], schemaNames: ['PostFieldValues'] });
  assert.equal(artifact, await readFile(new URL('../../core/api-client/src/generated/post-fields-validators.ts', import.meta.url), 'utf8'));
  assert.ok(Buffer.byteLength(artifact) <= MAX_VALIDATOR_ARTIFACT_BYTES);
  const compiled = await import('data:text/javascript;base64,' + Buffer.from(artifact).toString('base64'));
  assert.equal(compiled.schema_PostFieldValues({ revision: 'a'.repeat(43), answers: [] }), false);
});

test('compact diagnostics preserve validation and constant data resembling an Ajv error', async () => {
  const changed = structuredClone(document);
  const metadata = { keyword: 'type', instancePath: '/example', schemaPath: '#/example', params: { type: 'string' }, title: 'A constant', description: 'Data, not schema annotation', default: 'Preserved' };
  changed.components.schemas.CreateAdminTerm.properties.metadata = { const: metadata };
  const artifact = await generateValidationArtifact(changed);
  const compiled = await import('data:text/javascript;base64,' + Buffer.from(artifact).toString('base64'));
  const request = { path: {}, query: {}, body: { taxonomy: 'category', locale: 'en', name: 'Example', slug: 'example', metadata } };
  assert.equal(compiled.createAdminTerm_request(request), true);
  assert.equal(compiled.createAdminTerm_request({ ...request, body: { ...request.body, metadata: { keyword: 'type', instancePath: '/example' } } }), false);
  const error = compiled.createAdminTerm_request.errors[0];
  assert.equal(error.keyword, 'const');
  assert.equal(error.instancePath, '/body/metadata');
  assert.deepEqual(Object.keys(error).sort(), ['instancePath', 'keyword']);
});

test('authoring bounds come from the same create/update and query contracts', () => {
  const { fieldLimits } = operationValidationSchemas(document);
  assert.deepEqual(fieldLimits, { name: 160, slug: 120, description: 4000, search: 100, offset: 10000 });
  const changed = structuredClone(document);
  changed.components.schemas.CreateAdminTerm.properties.description.maxLength = 5000;
  changed.components.schemas.UpdateAdminTerm.properties.description.maxLength = 5000;
  assert.equal(operationValidationSchemas(changed).fieldLimits.description, 5000);
  for (const maximum of [undefined, 0, 1.5, 100001]) {
    const invalid = structuredClone(document);
    invalid.components.schemas.CreateAdminTerm.properties.name.maxLength = maximum;
    assert.throws(() => operationValidationSchemas(invalid), /limits must agree/u);
  }
  const mismatch = structuredClone(document);
  mismatch.components.schemas.UpdateAdminTerm.properties.slug.maxLength = 121;
  assert.throws(() => operationValidationSchemas(mismatch), /limits must agree/u);
});

test('schema expansion rejects shared YAML aliases, sparse arrays and excessive scalar bytes before compilation', () => {
  const aliases = structuredClone(document);
  let alias = { type: 'string' };
  for (let level = 0; level < 17; level++) alias = { allOf: [alias, alias] };
  aliases.components.schemas.CreateAdminTerm = alias;
  assert.throws(() => operationValidationSchemas(aliases), /100000 nodes/u);
  const sparse = structuredClone(document); sparse.components.schemas.CreateAdminTerm.required = new Array(1_000_000_000);
  assert.throws(() => operationValidationSchemas(sparse), /100000 nodes/u);
  const scalar = structuredClone(document); scalar.components.schemas.CreateAdminTerm.description = 'a'.repeat(3 * 1024 * 1024);
  assert.throws(() => operationValidationSchemas(scalar), /8 MiB/u);
});

test('schema source reads bound allocation, reject torn/replaced files and close every opened descriptor', async () => {
  const temporaryRoot = path.resolve(tmpdir());
  const directory = await mkdtemp(path.join(temporaryRoot, 'platform-openapi-validation-'));
  if (path.dirname(path.resolve(directory)) !== temporaryRoot || !path.basename(directory).startsWith('platform-openapi-validation-')) throw new Error('Temporary validation fixture escaped its owner.');
  const filename = path.join(directory, 'source.yaml');
  try {
    await writeFile(filename, 'openapi: 3.1.0\n');
    assert.equal(await readValidationSource(filename), 'openapi: 3.1.0\n');
    await assert.rejects(() => readValidationSource(directory), /regular file/u);
    await writeFile(filename, Buffer.alloc(MAX_SCHEMA_SOURCE_BYTES + 1));
    let opened = false;
    await assert.rejects(() => readValidationSource(filename, MAX_SCHEMA_SOURCE_BYTES, { lstat, open: async (...args) => { opened = true; return open(...args); } }), /byte limit/u);
    assert.equal(opened, false);
    for (const variant of ['torn', 'replaced']) {
      await writeFile(filename, 'openapi: 3.1.0\n');
      let closed = false;
      let changed = false;
      const filesystem = { lstat, open: async (...args) => {
        const handle = await open(...args);
        return { stat: (...statArgs) => handle.stat(...statArgs), read: async (...readArgs) => {
          const result = await handle.read(...readArgs);
          if (!changed) {
            changed = true;
            if (variant === 'torn') await appendFile(filename, '# changed\n');
            else { await rm(filename); await writeFile(filename, 'openapi: 3.1.0\n'); }
          }
          return result;
        }, close: async () => { closed = true; await handle.close(); } };
      } };
      await assert.rejects(() => readValidationSource(filename, MAX_SCHEMA_SOURCE_BYTES, filesystem), /changed/u);
      assert.equal(closed, true);
    }
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('schema change checks retain file IDs and timestamps beyond Number precision', async () => {
  for (const property of ['ino', 'mtimeNs', 'ctimeNs']) {
    const value = property === 'ino' ? 2n ** 53n : 2n ** 60n;
    assert.equal(Number(value), Number(value + 1n));
    const before = { dev: 1n, ino: 1n, size: 1n, mtimeNs: 1n, ctimeNs: 1n,
      [property]: value, isFile: () => true, isSymbolicLink: () => false };
    let changed = false, closed = false;
    const stat = async options => {
      assert.equal(options.bigint, true);
      return changed ? { ...before, [property]: value + 1n } : before;
    };
    await assert.rejects(() => readValidationSource('source.yaml', MAX_SCHEMA_SOURCE_BYTES, {
      lstat: (_filename, options) => stat(options),
      open: async () => ({ stat, read: async (buffer, offset) => {
        if (changed) return { bytesRead: 0 };
        buffer[offset] = 120; changed = true; return { bytesRead: 1 };
      }, close: async () => { closed = true; } }),
    }), /changed/u);
    assert.equal(closed, true);
  }
});

test('closed composed detail schemas retain canonical base field references and reject accidental extension leaks', () => {
  for (const [child, base] of [['BackgroundTaskDetail', 'BackgroundTaskSummary'], ['NetworkSubscriptionSummary', 'NetworkSubscription'], ['FormDefinition', 'FormSummary'], ['FormSubmissionDetail', 'FormSubmissionSummary']]) {
    const schema = document.components.schemas[child];
    assert.equal(schema.additionalProperties, false);
    for (const field of Object.keys(document.components.schemas[base].properties)) assert.equal(schema.properties[field].$ref, `#/components/schemas/${base}/properties/${field}`);
    for (const field of document.components.schemas[base].required) assert.ok(schema.required.includes(field));
  }
  const ajv = new Ajv2020({ strict: false }); addFormats(ajv);
  ajv.addSchema({ $id: 'urn:platform:openapi', components: document.components });
  const validate = ajv.compile({ $ref: 'urn:platform:openapi#/components/schemas/CreateSite' });
  const body = { name: 'Example', url: 'https://example.test', url_aliases: [], url_redirects: [], tagline: '', administration_email: 'admin@example.test', phone: '', status: 'public', locale: 'en', timezone: 'UTC', date_format: 'Y-m-d', icon_asset_id: null, network_id: '1' };
  assert.equal(validate(body), true, JSON.stringify(validate.errors));
  assert.equal(validate({ ...body, private_secret: 'hidden' }), false);
  for (const field of ['opens_at', 'closes_at', 'response_limit', 'retention_days']) {
    for (const name of ['FormDefinition', 'UpdateForm']) {
      const validator = ajv.compile({ ...document.components.schemas[name].properties[field] });
      assert.equal(validator(null), true);
      assert.equal(validator({}), false);
    }
  }
});
