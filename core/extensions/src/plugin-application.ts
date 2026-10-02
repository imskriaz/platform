import { validExtensionKey } from './manifest.ts';
import type { PluginHost } from './plugin-runtime.ts';

export type PluginScalar = string | number | boolean;
export const MAX_PLUGIN_SETTING_VALUE_BYTES = 256 * 1024;
/** Text must round-trip through UTF-8/PostgreSQL without replacing lone UTF-16
 * surrogates. Unicode regex treats a valid surrogate pair as one code point. */
export function validPluginText(value: unknown, maximumLength: number): value is string {
  return typeof value === 'string' && value.length <= maximumLength && !/[\u0000\uD800-\uDFFF]/u.test(value);
}
export type PluginField = Readonly<{
  key: string;
  label: string;
  kind: 'text' | 'integer' | 'boolean';
  maxLength?: number;
  minimum?: number;
  maximum?: number;
}>;
export type PluginSetting = Readonly<
  | { key: string; label: string; kind: 'text'; maxLength: number; default: '' }
  | { key: string; label: string; kind: 'integer'; minimum: number; maximum: number; default: number }
  | { key: string; label: string; kind: 'boolean'; default: boolean }
>;
export type PluginOperation = Readonly<{
  key: string;
  label: string;
  input: readonly PluginField[];
  output: readonly PluginField[];
}>;
export type PluginApplication = Readonly<{
  sdkVersion: 1;
  label: string;
  messages: readonly string[];
  operations: readonly PluginOperation[];
  settings: readonly PluginSetting[];
  screens: readonly Readonly<{ key: string; label: string; operationKey: string }>[];
  hooks: readonly Readonly<{ key: string; kind: 'action' | 'filter'; priority: number }>[];
}>;
export type PluginApplicationOperationContext = Readonly<{
  /** Stable identity supplied by the invoking host; retries retain this UUID. */
  idempotencyKey: string;
  settings: Readonly<Record<string, PluginScalar>>;
  signal: AbortSignal;
  host?: PluginHost;
  applyFilters(key: string, value: unknown): Promise<unknown>;
  doAction(key: string, value: unknown): Promise<void>;
}>;
export type PluginApplicationHandlers = Readonly<{
  operations: Readonly<Record<string, (input: Readonly<Record<string, PluginScalar>>, context: PluginApplicationOperationContext) => Readonly<Record<string, PluginScalar>> | Promise<Readonly<Record<string, PluginScalar>>>>>;
  hooks?: Readonly<Record<string, (value: unknown, context: Readonly<{ signal: AbortSignal }>) => unknown | Promise<unknown>>>;
}>;
export type PluginApplicationRegistrationScope = Readonly<{
  register(descriptor: PluginApplication, handlers: PluginApplicationHandlers): void;
}>;

const MAX_FIELDS = 16;
const MAX_TEXT = 32_768;
const FIELD_KEY = /^[a-z][a-z0-9_]{0,47}$/u;
function invalid(): never { throw new TypeError('The Plugin application descriptor is invalid.'); }
function object(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const result = value as Record<string, unknown>;
  if (Object.keys(result).some((key) => !allowed.includes(key))) invalid();
  return result;
}
function text(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 160 || /[\u0000-\u001f\u007f]/u.test(value)) invalid();
  return value;
}
function array(value: unknown, maximum = MAX_FIELDS): readonly unknown[] {
  if (!Array.isArray(value) || value.length > maximum) invalid();
  return value;
}
function integer(value: unknown, minimum: number, maximum: number): number {
  if (!Number.isSafeInteger(value) || (value as number) < minimum || (value as number) > maximum) invalid();
  return value as number;
}
function unique<T extends { key: string }>(items: readonly T[]): readonly T[] {
  if (new Set(items.map(({ key }) => key)).size !== items.length) invalid();
  return Object.freeze(items);
}
function ownedKey(value: unknown, owner: string): string {
  if (typeof value !== 'string' || !value.startsWith(`${owner}.`) || !FIELD_KEY.test(value.slice(owner.length + 1))) invalid();
  return value;
}
function field(value: unknown, setting = false): PluginField | PluginSetting {
  const input = object(value, ['key', 'label', 'kind', 'minimum', 'maximum', 'maxLength', ...(setting ? ['default'] : [])]);
  if (typeof input.key !== 'string' || !FIELD_KEY.test(input.key)) invalid();
  const label = text(input.label);
  const kind = input.kind;
  let result: PluginField;
  if (kind === 'text') {
    if (input.minimum !== undefined || input.maximum !== undefined) invalid();
    result = { key: input.key, label, kind, maxLength: integer(input.maxLength, 1, MAX_TEXT) };
  } else if (kind === 'integer') {
    if (input.maxLength !== undefined) invalid();
    const minimum = integer(input.minimum, -1_000_000_000, 1_000_000_000);
    const maximum = integer(input.maximum, minimum, 1_000_000_000);
    result = { key: input.key, label, kind, minimum, maximum };
  } else if (kind === 'boolean') {
    if (input.minimum !== undefined || input.maximum !== undefined || input.maxLength !== undefined) invalid();
    result = { key: input.key, label, kind };
  } else invalid();
  if (setting) {
    if (kind === 'integer') integer(input.default, result.minimum!, result.maximum!);
    else if (kind === 'text') { if (input.default !== '') invalid(); }
    else if (typeof input.default !== 'boolean') invalid();
    return Object.freeze({ ...result, default: input.default }) as PluginSetting;
  }
  return Object.freeze(result);
}

export function parsePluginFields(value: unknown): readonly PluginField[] {
  return unique(array(value).map((value) => field(value)));
}

export function parsePluginApplication(value: unknown, owner: string): PluginApplication {
  if (!validExtensionKey(owner)) invalid();
  const input = object(value, ['sdkVersion', 'label', 'messages', 'operations', 'settings', 'screens', 'hooks']);
  if (input.sdkVersion !== 1) invalid();
  const labels = new Set<string>();
  const label = text(input.label); labels.add(label);
  const operations = unique(array(input.operations).map((value) => {
    const operation = object(value, ['key', 'label', 'input', 'output']);
    const inputFields = unique(array(operation.input).map((value) => field(value)));
    const outputFields = unique(array(operation.output).map((value) => field(value)));
    if (outputFields.length === 0) invalid();
    const label = text(operation.label); labels.add(label);
    for (const value of [...inputFields, ...outputFields]) labels.add(value.label);
    return Object.freeze({ key: ownedKey(operation.key, owner), label, input: inputFields, output: outputFields });
  }));
  if (operations.length === 0) invalid();
  const settings = unique(array(input.settings).map((value) => field(value, true) as PluginSetting));
  for (const value of settings) labels.add(value.label);
  const screens = unique(array(input.screens).map((value) => {
    const screen = object(value, ['key', 'label', 'operationKey']);
    const label = text(screen.label); labels.add(label);
    const operationKey = ownedKey(screen.operationKey, owner);
    if (!operations.some(({ key }) => key === operationKey)) invalid();
    return Object.freeze({ key: ownedKey(screen.key, owner), label, operationKey });
  }));
  if (screens.length === 0 || operations.some(({ key }) => !screens.some(({ operationKey }) => operationKey === key))) invalid();
  const hooks = unique(array(input.hooks, 32).map((value) => {
    const hook = object(value, ['key', 'kind', 'priority']);
    if (hook.kind !== 'action' && hook.kind !== 'filter') invalid();
    return Object.freeze({ key: ownedKey(hook.key, owner), kind: hook.kind, priority: integer(hook.priority, -1000, 1000) });
  }));
  const messages = array(input.messages, 128).map(text);
  if (messages.length !== labels.size || new Set(messages).size !== messages.length || messages.some((value) => !labels.has(value))) invalid();
  return Object.freeze({ sdkVersion: 1, label, messages: Object.freeze(messages), operations, settings, screens, hooks });
}

export function validatePluginValues(fields: readonly PluginField[], value: unknown): Readonly<Record<string, PluginScalar>> {
  const input = object(value, fields.map(({ key }) => key));
  if (Object.keys(input).length !== fields.length) invalid();
  const result: Record<string, PluginScalar> = {};
  for (const definition of fields) {
    const entry = input[definition.key];
    if (definition.kind === 'text') {
      if (!validPluginText(entry, definition.maxLength!)) invalid();
    } else if (definition.kind === 'integer') integer(entry, definition.minimum!, definition.maximum!);
    else if (typeof entry !== 'boolean') invalid();
    result[definition.key] = entry as PluginScalar;
  }
  return Object.freeze(result);
}

/** Leave bounded IPC capacity for the operation input and envelope. */
export function validatePluginSettingValues(fields: readonly PluginSetting[], value: unknown): Readonly<Record<string, PluginScalar>> {
  const values = validatePluginValues(fields, value);
  if (new TextEncoder().encode(JSON.stringify(values)).byteLength > MAX_PLUGIN_SETTING_VALUE_BYTES) invalid();
  return values;
}
