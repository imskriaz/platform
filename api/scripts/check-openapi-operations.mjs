import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { load } from 'js-yaml';

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const openAPIPath = path.join(apiRoot, 'openapi', 'openapi.yaml');
const operationContractsPath = path.join(apiRoot, 'src', 'http', 'operation-contracts.ts');
const supportedMethods = new Set(['delete', 'get', 'patch', 'post', 'put']);

export async function checkOpenAPIOperations({ requireComplete = false } = {}) {
  const document = load(await readFile(openAPIPath, 'utf8'));
  const documented = documentedOperations(document);
  const { implementedOperationContracts } = await import(pathToFileURL(operationContractsPath).href);
  const implemented = validateImplementedOperations(implementedOperationContracts);

  const documentedById = new Map(documented.map((operation) => [operation.operationId, operation]));
  const implementedById = new Map(implemented.map((operation) => [operation.operationId, operation]));
  const errors = [];

  for (const operation of implemented) {
    const contract = documentedById.get(operation.operationId);
    if (!contract) {
      errors.push(`Node registers undocumented operationId ${operation.operationId}.`);
      continue;
    }
    if (contract.method !== operation.method || contract.path !== operation.path) {
      errors.push(
        `${operation.operationId} must be ${contract.method} ${contract.path}, not ${operation.method} ${operation.path}.`,
      );
    }
  }

  const missing = documented.filter((operation) => !implementedById.has(operation.operationId));
  if (requireComplete && missing.length > 0) {
    errors.push(
      `Node is missing ${missing.length} OpenAPI operations:\n${missing
        .map((operation) => `  - ${operation.operationId}: ${operation.method} ${operation.path}`)
        .join('\n')}`,
    );
  }
  if (errors.length > 0) throw new Error(errors.join('\n'));

  return {
    documented: documented.length,
    implemented: implemented.length,
    missing,
  };
}

function documentedOperations(document) {
  if (!document || typeof document !== 'object' || !document.paths || typeof document.paths !== 'object') {
    throw new Error('OpenAPI contract must define a paths object.');
  }

  const operations = [];
  const operationIds = new Set();
  for (const [routePath, pathItem] of Object.entries(document.paths)) {
    if (!pathItem || typeof pathItem !== 'object') continue;
    for (const [method, operation] of Object.entries(pathItem)) {
      if (!supportedMethods.has(method)) continue;
      if (!operation || typeof operation !== 'object' || typeof operation.operationId !== 'string') {
        throw new Error(`OpenAPI operation ${method.toUpperCase()} ${routePath} needs an operationId.`);
      }
      if (operationIds.has(operation.operationId)) {
        throw new Error(`OpenAPI operationId ${operation.operationId} is duplicated.`);
      }
      operationIds.add(operation.operationId);
      operations.push({
        operationId: operation.operationId,
        method: method.toUpperCase(),
        path: routePath,
      });
    }
  }
  if (operations.length === 0) throw new Error('OpenAPI contract defines no supported operations.');
  return operations;
}

function validateImplementedOperations(value) {
  if (!Array.isArray(value)) throw new Error('Node operation contracts must be an array.');
  const operationIds = new Set();
  const routes = new Set();
  return value.map((operation, index) => {
    if (!operation || typeof operation !== 'object') {
      throw new Error(`Node operation contract ${index} must be an object.`);
    }
    const { operationId, method, path: routePath } = operation;
    if (typeof operationId !== 'string' || !operationId) {
      throw new Error(`Node operation contract ${index} needs an operationId.`);
    }
    if (!['DELETE', 'GET', 'PATCH', 'POST', 'PUT'].includes(method)) {
      throw new Error(`Node operation ${operationId} has unsupported method ${String(method)}.`);
    }
    if (typeof routePath !== 'string' || !routePath.startsWith('/')) {
      throw new Error(`Node operation ${operationId} needs an absolute API path.`);
    }
    const routeKey = `${method} ${routePath}`;
    if (operationIds.has(operationId)) throw new Error(`Node operationId ${operationId} is duplicated.`);
    if (routes.has(routeKey)) throw new Error(`Node route ${routeKey} is duplicated.`);
    operationIds.add(operationId);
    routes.add(routeKey);
    return { operationId, method, path: routePath };
  });
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    const result = await checkOpenAPIOperations({
      requireComplete: process.argv.includes('--require-complete'),
    });
    console.log(
      `Node implements ${result.implemented}/${result.documented} authoritative OpenAPI operations; ${result.missing.length} remain.`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
