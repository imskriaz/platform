import * as compiled from './generated/validators.ts';
export { adminTermFieldLimits } from './generated/validators.ts';

export type ContractOperationId = keyof typeof compiled.validationOperations;
export type OperationRequest = { path: Record<string, unknown>; query: Record<string, unknown>; body?: unknown };
type Validator = ((value: unknown) => boolean) & { errors?: { keyword: string; instancePath: string }[] | null };
type OperationMetadata = { method: string; path: string; request: string; responses: Record<string, string | null>; query: Record<string, { type?: string; default?: unknown }> };
const validators = compiled as unknown as Record<string, Validator>;
const operations = compiled.validationOperations as Record<ContractOperationId, OperationMetadata>;
const operationRoutes = (Object.keys(operations) as ContractOperationId[]).map((id) => ({
  id, method: operations[id].method, pattern: new RegExp(`^${operations[id].path.replace(/\{[^}]+\}/gu, '[^/]+')}$`, 'u'),
}));
export const MAX_CONTRACT_DEPTH = 64;
export const MAX_CONTRACT_NODES = 100_000;
export const MAX_CONTRACT_BYTES = 8 * 1024 * 1024;

export class ContractValidationError extends Error {
  readonly kind: 'request' | 'response';
  readonly keyword: string;
  readonly path: string;

  constructor(kind: 'request' | 'response', keyword = 'contract', path = '') {
    super(kind === 'request' ? 'The request does not match its API contract.' : 'The response does not match its API contract.');
    this.name = 'ContractValidationError';
    this.kind = kind;
    this.keyword = keyword;
    this.path = path;
  }
}

function boundedValue(value: unknown, kind: 'request' | 'response', signal?: AbortSignal): void {
  const pending: { value: unknown; depth: number }[] = [{ value, depth: 0 }];
  let nodes = 0;
  let bytes = 0;
  while (pending.length) {
    signal?.throwIfAborted();
    const item = pending.pop()!;
    if (++nodes > MAX_CONTRACT_NODES || item.depth > MAX_CONTRACT_DEPTH) throw new ContractValidationError(kind, 'resource_limit');
    if (typeof item.value === 'string') bytes += item.value.length * 3;
    else if (item.value && typeof item.value === 'object') {
      if (Array.isArray(item.value) && item.value.length > MAX_CONTRACT_NODES - nodes - pending.length) throw new ContractValidationError(kind, 'resource_limit');
      for (const key in item.value) {
        if (!Object.hasOwn(item.value, key)) continue;
        if (pending.length + nodes >= MAX_CONTRACT_NODES) throw new ContractValidationError(kind, 'resource_limit');
        bytes += key.length * 3 + 4;
        pending.push({ value: (item.value as Record<string, unknown>)[key], depth: item.depth + 1 });
      }
    } else if (typeof item.value === 'number' && !Number.isFinite(item.value)) throw new ContractValidationError(kind, 'type');
    else if (!['boolean', 'number'].includes(typeof item.value) && item.value !== null && item.value !== undefined) throw new ContractValidationError(kind, 'type');
    bytes += 8;
    if (bytes > MAX_CONTRACT_BYTES) throw new ContractValidationError(kind, 'resource_limit');
  }
}

export function isContractOperation(operationId: string): operationId is ContractOperationId {
  return Object.hasOwn(operations, operationId);
}

function validate(name: string, value: unknown, kind: 'request' | 'response', signal?: AbortSignal): void {
  boundedValue(value, kind, signal);
  const validator = validators[name];
  if (!validator || !validator(value)) {
    const error = validator?.errors?.[0];
    throw new ContractValidationError(kind, error?.keyword.slice(0, 80), error?.instancePath.slice(0, 160));
  }
  signal?.throwIfAborted();
}

export function validateOperationRequest(id: ContractOperationId, value: OperationRequest, signal?: AbortSignal): void {
  validate(operations[id].request, value, 'request', signal);
}

export function validateOperationResponse(id: ContractOperationId, status: number, value: unknown, signal?: AbortSignal): void {
  const name = operations[id].responses[String(status)];
  if (name === null) {
    signal?.throwIfAborted();
    if (value !== undefined) throw new ContractValidationError('response', 'no_content');
  } else if (!name) throw new ContractValidationError('response', 'status');
  else validate(name, value, 'response', signal);
}

export function readOperationQuery(id: ContractOperationId, query: URLSearchParams): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const fields = operations[id].query;
  for (const [key, raw] of query) {
    if (!Object.hasOwn(fields, key) || Object.hasOwn(result, key)) throw new ContractValidationError('request', 'query');
    if (fields[key].type === 'integer') {
      if (!/^(?:0|[1-9][0-9]*)$/u.test(raw) || !Number.isSafeInteger(Number(raw))) throw new ContractValidationError('request', 'type');
      result[key] = Number(raw);
    } else result[key] = raw;
  }
  for (const [key, schema] of Object.entries(fields)) {
    if (!Object.hasOwn(result, key) && schema.default !== undefined) result[key] = schema.default;
  }
  return result;
}

export function contractOperationForRequest(path: string, method: string): ContractOperationId | undefined {
  const pathname = new URL(path, 'https://contract.invalid').pathname.replace(/^\/api\/v1(?=\/)/u, '');
  return operationRoutes.find((operation) => operation.method === method.toUpperCase() && operation.pattern.test(pathname))?.id;
}

export function readOperationPath(id: ContractOperationId, pathname: string): Record<string, unknown> {
  const actual = pathname.replace(/^\/api\/v1(?=\/)/u, '').split('/');
  const result: Record<string, unknown> = {};
  operations[id].path.split('/').forEach((part, index) => {
    if (part.startsWith('{')) {
      try { result[part.slice(1, -1)] = decodeURIComponent(actual[index]); }
      catch { throw new ContractValidationError('request', 'path'); }
    }
  });
  return result;
}
