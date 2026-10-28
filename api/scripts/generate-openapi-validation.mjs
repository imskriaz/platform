import { readFile, writeFile, rename, rm, lstat, open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, workerData } from 'node:worker_threads';

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = path.join(apiRoot, 'openapi/openapi.yaml');
const targetPath = path.resolve(apiRoot, '../core/api-client/src/generated/validators.ts');
export const validationOperationIds = Object.freeze([
  'listAdminTerms', 'getAdminTerm', 'createAdminTerm', 'updateAdminTerm', 'deleteAdminTerm',
]);
export const validationSchemaNames = Object.freeze(['ApiInfo', 'AdminAsset', 'SiteDesignSystem', 'SiteNavigationPlacement', 'SiteWidgetPlacement', 'SiteThemeLayout']);
export const authValidationSelection = Object.freeze({ operationIds: Object.freeze(['getAuthSession', 'getAdminEnvironment']),
  schemaNames: Object.freeze(['AuthSession', 'AdminEnvironment']) });
export const blockValidationOperationIds = Object.freeze(['previewAdminPostBlocks']);
export const patternValidationOperationIds = Object.freeze([
  'listAdminBlockPatterns', 'getAdminBlockPattern', 'createAdminBlockPattern',
  'updateAdminBlockPattern', 'publishAdminBlockPattern', 'deleteAdminBlockPattern',
]);
export const noteValidationOperationIds = Object.freeze(['listAdminBlockNotes', 'createAdminBlockNote', 'updateAdminBlockNote', 'deleteAdminBlockNote']);
export const postListValidationSelection = Object.freeze({ operationIds: Object.freeze(['listPosts']), schemaNames: Object.freeze([]) });
export const blockValidationSelection = Object.freeze({ operationIds: blockValidationOperationIds,
  schemaNames: Object.freeze(['BlockMetadata', 'BlockStyle', 'BlockPreview', 'PublicBlockTree']) });
export const patternValidationSelection = Object.freeze({ operationIds: patternValidationOperationIds, schemaNames: Object.freeze(['BlockPattern']) });
export const noteValidationSelection = Object.freeze({ operationIds: noteValidationOperationIds, schemaNames: Object.freeze(['BlockAuthoringNote']) });
export const MAX_VALIDATOR_ARTIFACT_BYTES = 128 * 1024;
export const MAX_SCHEMA_SOURCE_BYTES = 2 * 1024 * 1024;
export const MAX_SCHEMA_NODES = 100_000;
export const MAX_SCHEMA_EXPANSION_BYTES = 8 * 1024 * 1024;

export async function readValidationSource(filename, maximumBytes = MAX_SCHEMA_SOURCE_BYTES, filesystem = { lstat, open }) {
  if (!Number.isSafeInteger(maximumBytes) || maximumBytes < 1 || maximumBytes > MAX_SCHEMA_SOURCE_BYTES) throw new Error('Validation file byte limit is invalid.');
  const before = await filesystem.lstat(filename, { bigint: true });
  if (!before.isFile() || before.isSymbolicLink() || before.size > BigInt(maximumBytes)) throw new Error('Validation input must be a regular file within its byte limit.');
  const sameFile = (stat) => stat.isFile() && stat.dev === before.dev && stat.ino === before.ino
    && stat.size === before.size && stat.mtimeNs === before.mtimeNs && stat.ctimeNs === before.ctimeNs;
  const handle = await filesystem.open(filename, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    if (!sameFile(await handle.stat({ bigint: true }))) throw new Error('OpenAPI source changed before reading.');
    const size = Number(before.size);
    const content = Buffer.alloc(size + 1);
    let bytes = 0;
    while (bytes < content.length) {
      const { bytesRead } = await handle.read(content, bytes, content.length - bytes, bytes);
      if (!bytesRead) break;
      bytes += bytesRead;
    }
    if (bytes !== size || !sameFile(await handle.stat({ bigint: true })) || !sameFile(await filesystem.lstat(filename, { bigint: true }))) throw new Error('OpenAPI source changed while reading.');
    return new TextDecoder('utf-8', { fatal: true }).decode(content.subarray(0, bytes));
  } finally { await handle.close(); }
}

export function operationValidationSchemas(document, selection = { operationIds: validationOperationIds, schemaNames: validationSchemaNames }) {
  if (!document || document.openapi !== '3.1.0') throw new Error('Validation requires canonical OpenAPI 3.1.0.');
  const resolve = (value) => {
    if (!value?.$ref) return value;
    if (!value.$ref.startsWith('#/')) throw new Error('Only local OpenAPI references are supported.');
    const resolved = value.$ref.slice(2).split('/').reduce((current, key) => current?.[key.replaceAll('~1', '/').replaceAll('~0', '~')], document);
    if (!resolved) throw new Error(`Unresolved OpenAPI reference ${value.$ref}.`);
    return resolved;
  };
  const schemas = {};
  const operations = {};
  const referenced = new Set();
  let schemaNodes = 0;
  let expansionBytes = 0;
  const convert = (value, depth = 0, position = 'schema') => {
    if (++schemaNodes > MAX_SCHEMA_NODES) throw new Error('OpenAPI schema expansion exceeds 100000 nodes.');
    expansionBytes += typeof value === 'string' ? value.length * 3 + 8 : 8;
    if (expansionBytes > MAX_SCHEMA_EXPANSION_BYTES) throw new Error('OpenAPI schema expansion exceeds 8 MiB.');
    if (depth > 64) throw new Error('OpenAPI schema depth exceeds 64.');
    if (Array.isArray(value)) {
      if (value.length > MAX_SCHEMA_NODES - schemaNodes) throw new Error('OpenAPI schema expansion exceeds 100000 nodes.');
      return value.map((item) => convert(item, depth + 1, position));
    }
    if (!value || typeof value !== 'object') return value;
    if (position === 'schema' && 'nullable' in value && typeof value.nullable === 'boolean') throw new Error('OpenAPI 3.1 schemas must use a null type, never nullable.');
    const result = {};
    for (const key in value) {
      if (!Object.hasOwn(value, key)) continue;
      const item = value[key];
      // Annotation text has no validation effect and need not ship in a browser validator.
      if (position === 'schema' && ['description', 'title', 'examples', 'default', 'deprecated'].includes(key)) {
        convert(item, depth + 1, 'data');
        continue;
      }
      // JavaScript cannot represent the full PostgreSQL int64 range. Keep
      // generated browser validators honest by enforcing the safe numeric
      // range while dropping the non-portable format annotation.
      if (position === 'schema' && key === 'format' && item === 'int64') {
        if (!Object.hasOwn(result, 'minimum')) result.minimum = -Number.MAX_SAFE_INTEGER;
        if (!Object.hasOwn(result, 'maximum')) result.maximum = Number.MAX_SAFE_INTEGER;
        continue;
      }
      expansionBytes += key.length * 3 + 4;
      if (expansionBytes > MAX_SCHEMA_EXPANSION_BYTES) throw new Error('OpenAPI schema expansion exceeds 8 MiB.');
      if (position === 'schema' && key === '$ref') {
        resolve(value);
        if (!item.startsWith('#/components/schemas/')) throw new Error('Schema references must target canonical components/schemas.');
        referenced.add(item.split('/')[3]);
        result.$ref = item.replace('#/components/schemas/', '#/$defs/');
      } else {
        const next = position === 'map' ? 'schema' : position === 'data' || ['const', 'enum'].includes(key) ? 'data'
          : ['properties', 'patternProperties', '$defs', 'definitions', 'dependentSchemas'].includes(key) ? 'map' : 'schema';
        result[key] = convert(item, depth + 1, next);
      }
    }
    return result;
  };
  for (const [routePath, pathItem] of Object.entries(document.paths)) {
    for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
      const operation = pathItem[method];
      if (!operation || !selection.operationIds.includes(operation.operationId)) continue;
      const id = operation.operationId;
      if (operations[id]) throw new Error(`Duplicate operation ${id}.`);
      const properties = {};
      const parameters = {};
      if ((pathItem.parameters?.length ?? 0) + (operation.parameters?.length ?? 0) > 32) throw new Error('Operation parameter count exceeds 32.');
      for (const location of ['path', 'query']) {
        const entries = [...(pathItem.parameters ?? []), ...(operation.parameters ?? [])].map(resolve).filter((parameter) => parameter.in === location);
        if (entries.length > 32) throw new Error('Operation parameter count exceeds 32.');
        properties[location] = { type: 'object', additionalProperties: false, required: entries.filter((parameter) => parameter.required).map((parameter) => parameter.name), properties: Object.fromEntries(entries.map((parameter) => [parameter.name, convert(parameter.schema)])) };
        parameters[location] = Object.fromEntries(entries.map((parameter) => [parameter.name, resolve(parameter.schema)]));
      }
      const body = resolve(operation.requestBody);
      if (body) properties.body = convert(body.content?.['application/json']?.schema ?? (() => { throw new Error('Migrated bodies require JSON schemas.'); })());
      const requestName = `${id}_request`;
      schemas[requestName] = { type: 'object', additionalProperties: false, required: ['path', 'query', ...(body?.required ? ['body'] : [])], properties };
      const responses = {};
      for (const [status, response] of Object.entries(operation.responses)) {
        const schema = resolve(response).content?.['application/json']?.schema;
        if (schema) {
          const name = schema.$ref?.startsWith('#/components/schemas/') ? `response_${schema.$ref.split('/').at(-1)}` : `${id}_response_${status}`;
          schemas[name] = convert(schema);
          responses[status] = name;
        } else if (status === '204') responses[status] = null;
        else throw new Error(`Missing JSON response schema for ${id}/${status}.`);
      }
      operations[id] = { method: method.toUpperCase(), path: routePath, request: requestName, responses, query: parameters.query };
    }
  }
  if (selection.operationIds.some((id) => !operations[id])) throw new Error('A migrated operation is missing from OpenAPI.');
  const componentSchemas = {};
  for (const name of selection.schemaNames) {
    const validatorName = `schema_${name}`;
    schemas[validatorName] = convert({ $ref: `#/components/schemas/${name}` });
    componentSchemas[name] = validatorName;
  }
  const definitions = {};
  for (const name of referenced) {
    if (Object.keys(definitions).length >= 128) throw new Error('Schema compilation exceeds 128 definitions.');
    definitions[name] = convert(resolve({ $ref: `#/components/schemas/${name}` }));
  }
  const fieldLimits = {};
  for (const field of operations.listAdminTerms ? ['name', 'slug', 'description'] : []) {
    const create = definitions.CreateAdminTerm?.properties?.[field]?.maxLength;
    const update = definitions.UpdateAdminTerm?.properties?.[field]?.maxLength;
    if (!Number.isSafeInteger(create) || create < 1 || create > 100_000 || create !== update) throw new Error(`AdminTerm ${field} limits must agree in create and update.`);
    fieldLimits[field] = create;
  }
  for (const [field, keyword] of operations.listAdminTerms ? [['search', 'maxLength'], ['offset', 'maximum']] : []) {
    const maximum = operations.listAdminTerms.query[field]?.[keyword];
    if (!Number.isSafeInteger(maximum) || maximum < 1 || maximum > 100_000) throw new Error(`AdminTerm ${field} limit is invalid.`);
    fieldLimits[field] = maximum;
  }
  return { schemas, operations, definitions, fieldLimits, componentSchemas };
}

export async function generateValidationArtifact(document, selection) {
  const { schemas, operations, definitions, fieldLimits, componentSchemas } = operationValidationSchemas(document, selection);
  // These pinned compilers are CommonJS; avoid ESM export scanning in the bounded worker.
  const require = createRequire(import.meta.url);
  const Ajv2020 = require('ajv/dist/2020.js');
  const addFormats = require('ajv-formats');
  const standaloneCode = require('ajv/dist/standalone/index.js');
  const { build } = require('esbuild');
  const ts = require('typescript');
  const ajv = new Ajv2020({ strict: true, allErrors: false, ownProperties: true, coerceTypes: false, useDefaults: false, removeAdditional: false, inlineRefs: false, messages: false, code: { source: true, esm: true }, validateFormats: true });
  // Evaluation bookkeeping is needed only for contracts that declare these keywords.
  if (!/"unevaluated(?:Properties|Items)"\s*:/u.test(JSON.stringify({ definitions, schemas }))) ajv.opts.unevaluated = false;
  addFormats(ajv, ['date-time', 'uri', 'uuid', 'email']);
  ajv.addSchema({ $id: 'urn:platform:validation', $defs: { ...definitions, ...schemas } });
  const exports = Object.fromEntries(Object.keys(schemas).map((name) => [name, `urn:platform:validation#/$defs/${name}`]));
  // The public diagnostic contract consumes only keyword/path; omit unused Ajv schema text.
  const parsed = ts.createSourceFile('validators.js', standaloneCode(ajv, exports), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const transformed = ts.transform(parsed, [(context) => {
    const visit = (node) => {
      if (ts.isObjectLiteralExpression(node)) {
        const names = node.properties.map((property) => ts.isPropertyAssignment(property) && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) ? property.name.text : null);
        const instancePath = node.properties[names.indexOf('instancePath')];
        const runtimePath = instancePath && ts.isPropertyAssignment(instancePath) && (ts.isIdentifier(instancePath.initializer) || ts.isBinaryExpression(instancePath.initializer));
        const assignedError = ts.isArrayLiteralExpression(node.parent) && ts.isBinaryExpression(node.parent.parent)
          && node.parent.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(node.parent.parent.left)
          && node.parent.parent.left.name.text === 'errors';
        if ((runtimePath || assignedError) && names.includes('keyword') && names.every((name) => ['keyword', 'instancePath', 'schemaPath', 'params'].includes(name))) {
          return ts.factory.updateObjectLiteralExpression(node, node.properties.filter((_, index) => names[index] === 'keyword' || names[index] === 'instancePath'));
        }
      }
      return ts.visitEachChild(node, visit, context);
    };
    return (node) => ts.visitNode(node, visit);
  }]);
  let compiled;
  try { compiled = ts.createPrinter().printFile(transformed.transformed[0]); }
  finally { transformed.dispose(); }
  const source = compiled + `\nexport const validationOperations = ${JSON.stringify(operations)};\nexport const validationSchemas = ${JSON.stringify(componentSchemas)};\nexport const adminTermFieldLimits = Object.freeze(${JSON.stringify(fieldLimits)});\n`;
  const result = await build({ stdin: { contents: source, resolveDir: apiRoot, sourcefile: 'compiled-openapi-validation.js' }, bundle: true, platform: 'browser', format: 'esm', target: 'es2022', write: false, minify: true, legalComments: 'inline', metafile: true });
  if (Object.values(result.metafile.outputs).some((output) => output.imports.length)) throw new Error('Standalone browser validators must have no external runtime imports.');
  const notices = await Promise.all(['ajv', 'ajv-formats'].map(async (name) => {
    const manifestPath = fileURLToPath(import.meta.resolve(`${name}/package.json`));
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    return `${name} ${manifest.version} (bundled runtime helpers)\n${await readFile(path.join(path.dirname(manifestPath), 'LICENSE'), 'utf8')}`;
  }));
  const artifact = '// @ts-nocheck\n// Generated from api/openapi/openapi.yaml; run api/scripts/generate-openapi-validation.mjs.\n/*!\n' + notices.join('\n') + '*/\n' + result.outputFiles[0].text;
  if (Buffer.byteLength(artifact) > MAX_VALIDATOR_ARTIFACT_BYTES) throw new Error(`Compiled validator artifact is ${Buffer.byteLength(artifact)} bytes and exceeds 128 KiB.`);
  return artifact;
}

async function generate(check) {
  const { load } = await import('js-yaml');
  const source = await readValidationSource(sourcePath);
  const family = workerData?.family ?? 'core';
  const filename = family === 'core' ? targetPath : path.join(path.dirname(targetPath), `${family}-validators.ts`);
  const selection = family === 'auth' ? authValidationSelection : family === 'post' ? {operationIds: [], schemaNames: ['Post']} : family === 'post-fields' ? {operationIds: [], schemaNames: ['PostFieldValues']} : family === 'posts' ? postListValidationSelection : family === 'block' ? blockValidationSelection
    : family === 'pattern' ? patternValidationSelection : family === 'note' ? noteValidationSelection : undefined;
  const artifact = await generateValidationArtifact(load(source), selection);
  if (check) {
    if (await readValidationSource(filename, MAX_VALIDATOR_ARTIFACT_BYTES) !== artifact) throw new Error('Generated OpenAPI validation is stale; run generate:validation.');
    return;
  }
  const temporaryPath = `${filename}.${process.pid}.tmp`;
  try {
    await writeFile(temporaryPath, artifact, { flag: 'wx' });
    await rename(temporaryPath, filename);
  } finally { await rm(temporaryPath, { force: true }); }
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  if (isMainThread) {
    for (const family of ['core', 'auth', 'post', 'post-fields', 'posts', 'block', 'pattern', 'note']) await new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { check: process.argv.includes('--check'), family }, resourceLimits: { maxOldGenerationSizeMb: 256 } });
    const timer = setTimeout(() => { void worker.terminate(); console.error('OpenAPI validation generation exceeded 15 seconds.'); process.exitCode = 1; }, 15_000);
    worker.once('error', (error) => { console.error(error.message); process.exitCode = 1; });
    worker.once('exit', (code) => { clearTimeout(timer); if (code) { process.exitCode = 1; reject(new Error('OpenAPI generation failed.')); } else resolve(); });
    });
  } else {
    await generate(workerData.check);
  }
}
