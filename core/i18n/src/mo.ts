const LITTLE_ENDIAN_MAGIC = 0x950412de;
const BIG_ENDIAN_MAGIC = 0xde120495;
export const GETTEXT_CATALOG_MAX_BYTES = 10 * 1024 * 1024;
const DEFAULT_MAX_MESSAGES = 100_000;
const MAX_STRING_BYTES = 1024 * 1024;

export type GettextCatalog = Readonly<{
  headers: ReadonlyMap<string, string>;
  messages: ReadonlyMap<string, readonly string[]>;
  nplurals: number;
  pluralIndex: (count: number) => number;
  pluralForms: string;
}>;

export type GettextPluralForms = Readonly<{
  nplurals: number;
  select: (count: number) => number;
}>;

export function parseMO(
  content: Uint8Array,
  limits: Readonly<{ maxBytes?: number; maxMessages?: number }> = {},
): GettextCatalog {
  const maxBytes = limits.maxBytes ?? GETTEXT_CATALOG_MAX_BYTES;
  const maxMessages = limits.maxMessages ?? DEFAULT_MAX_MESSAGES;
  if (content.byteLength < 28 || content.byteLength > maxBytes) throw new InvalidMOError('The MO file size is invalid.');
  const view = new DataView(content.buffer, content.byteOffset, content.byteLength);
  const magic = view.getUint32(0, true);
  const littleEndian = magic === LITTLE_ENDIAN_MAGIC ? true : magic === BIG_ENDIAN_MAGIC ? false : invalid('The MO file signature is invalid.');
  const revision = view.getUint32(4, littleEndian);
  const messageCount = view.getUint32(8, littleEndian);
  const originalsOffset = view.getUint32(12, littleEndian);
  const translationsOffset = view.getUint32(16, littleEndian);
  if ((revision >>> 16) > 1 || messageCount > maxMessages) invalid('The MO file header is unsupported.');
  assertTable(content.byteLength, originalsOffset, messageCount);
  assertTable(content.byteLength, translationsOffset, messageCount);

  const decoder = new TextDecoder('utf-8', { fatal: true });
  const decodedBudget = { remaining: maxBytes };
  const rawMessages = new Map<string, readonly string[]>();
  let headerText = '';
  for (let index = 0; index < messageCount; index += 1) {
    const original = readString(content, view, originalsOffset + index * 8, littleEndian, decoder, decodedBudget);
    const translation = readString(content, view, translationsOffset + index * 8, littleEndian, decoder, decodedBudget);
    if (original === '') {
      headerText = translation;
      continue;
    }
    if (rawMessages.has(original)) invalid('The MO file contains duplicate messages.');
    rawMessages.set(original, Object.freeze(translation.split('\0')));
  }

  const headers = parseHeaders(headerText);
  const contentType = headers.get('content-type') ?? '';
  if (contentType && !/charset\s*=\s*utf-?8(?:\s*;|$)/iu.test(contentType)) invalid('The MO file must use UTF-8.');
  const pluralForms = headers.get('plural-forms') ?? 'nplurals=2; plural=(n != 1);';
  const plural = compileGettextPluralForms(pluralForms);
  for (const [original, translations] of rawMessages) {
    const message = original.includes('\u0004') ? original.slice(original.indexOf('\u0004') + 1) : original;
    const expected = message.includes('\0') ? plural.nplurals : 1;
    if (translations.length !== expected) invalid('The MO translation form count is invalid.');
  }
  return Object.freeze({
    headers,
    messages: rawMessages,
    nplurals: plural.nplurals,
    pluralIndex: plural.select,
    pluralForms,
  });
}

export function gettext(catalog: GettextCatalog, message: string, context?: string): string {
  const key = context ? `${context}\u0004${message}` : message;
  return catalog.messages.get(key)?.[0] || message;
}

export function ngettext(
  catalog: GettextCatalog,
  singular: string,
  plural: string,
  count: number,
  context?: string,
): string {
  const original = `${singular}\0${plural}`;
  const key = context ? `${context}\u0004${original}` : original;
  const translations = catalog.messages.get(key);
  return translations?.[catalog.pluralIndex(count)] || (count === 1 ? singular : plural);
}

function readString(content: Uint8Array, view: DataView, tableOffset: number, littleEndian: boolean, decoder: TextDecoder, budget: { remaining: number }): string {
  const length = view.getUint32(tableOffset, littleEndian);
  const offset = view.getUint32(tableOffset + 4, littleEndian);
  if (length > MAX_STRING_BYTES || offset > content.byteLength || length > content.byteLength - offset) invalid('The MO string table is invalid.');
  if (length > budget.remaining) invalid('The MO decoded text exceeds its size limit.');
  budget.remaining -= length;
  try {
    return decoder.decode(content.subarray(offset, offset + length));
  } catch {
    return invalid('The MO file contains invalid UTF-8.');
  }
}

function assertTable(size: number, offset: number, count: number): void {
  const tableBytes = count * 8;
  if (!Number.isSafeInteger(tableBytes) || offset > size || tableBytes > size - offset) invalid('The MO string table is invalid.');
}

function parseHeaders(value: string): ReadonlyMap<string, string> {
  const headers = new Map<string, string>();
  for (const line of value.split(/\r?\n/u)) {
    if (!line) continue;
    const separator = line.indexOf(':');
    if (separator <= 0) invalid('The MO metadata header is invalid.');
    const key = line.slice(0, separator).trim().toLocaleLowerCase('en-US');
    const headerValue = line.slice(separator + 1).trim();
    if (!/^[a-z][a-z0-9-]*$/u.test(key) || headers.has(key)) invalid('The MO metadata header is invalid.');
    headers.set(key, headerValue);
  }
  return headers;
}

export function compileGettextPluralForms(value: string): GettextPluralForms {
  if (typeof value !== 'string' || value.length < 1 || value.length > 300) invalid('The MO plural forms are invalid.');
  const pluralCount = /(?:^|;)\s*nplurals\s*=\s*([1-9][0-9]?)\s*(?:;|$)/iu.exec(value);
  const expression = /(?:^|;)\s*plural\s*=\s*([^;]+)\s*(?:;|$)/iu.exec(value);
  if (!pluralCount || !expression) invalid('The MO plural forms are invalid.');
  const nplurals = Number(pluralCount[1]);
  if (nplurals > 20 || expression[1]!.length > 200) invalid('The MO plural forms are invalid.');
  const evaluate = compilePluralExpression(expression[1]!);
  return Object.freeze({
    nplurals,
    select: (count) => {
      if (!Number.isSafeInteger(count)) return 0;
      const selected = evaluate(count);
      return Number.isSafeInteger(selected) && selected >= 0 && selected < nplurals ? selected : 0;
    },
  });
}

type Token = { type: 'number'; value: number } | { type: 'n' } | { type: 'operator'; value: string } | { type: 'end' };
type Expression = (count: number) => number;

function compilePluralExpression(source: string): Expression {
  const tokens = tokenize(source);
  let position = 0;
  const current = () => tokens[position] ?? { type: 'end' as const };
  const take = (operator: string): boolean => {
    const token = current();
    if (token.type !== 'operator' || token.value !== operator) return false;
    position += 1;
    return true;
  };
  const binary = (next: () => Expression, operators: readonly string[]): Expression => {
    let left = next();
    while (true) {
      const token = current();
      if (token.type !== 'operator' || !operators.includes(token.value)) break;
      const operator = token.value;
      position += 1;
      const right = next();
      const previous = left;
      left = (count) => calculate(operator, previous(count), right(count));
    }
    return left;
  };
  const primary = (): Expression => {
    const token = current();
    if (token.type === 'number') { position += 1; return () => token.value; }
    if (token.type === 'n') { position += 1; return (count) => count; }
    if (take('(')) { const nested = conditional(); if (!take(')')) invalid('The MO plural expression is invalid.'); return nested; }
    return invalid('The MO plural expression is invalid.');
  };
  const unary = (): Expression => {
    if (take('!')) { const operand = unary(); return (count) => operand(count) ? 0 : 1; }
    if (take('-')) { const operand = unary(); return (count) => -operand(count); }
    if (take('+')) return unary();
    return primary();
  };
  const multiply = () => binary(unary, ['*', '/', '%']);
  const add = () => binary(multiply, ['+', '-']);
  const compare = () => binary(add, ['<', '<=', '>', '>=']);
  const equal = () => binary(compare, ['==', '!=']);
  const and = () => binary(equal, ['&&']);
  const or = () => binary(and, ['||']);
  const conditional = (): Expression => {
    const condition = or();
    if (!take('?')) return condition;
    const whenTrue = conditional();
    if (!take(':')) invalid('The MO plural expression is invalid.');
    const whenFalse = conditional();
    return (count) => condition(count) ? whenTrue(count) : whenFalse(count);
  };
  const result = conditional();
  if (current().type !== 'end') invalid('The MO plural expression is invalid.');
  return result;
}

function tokenize(source: string): Token[] {
  const result: Token[] = [];
  let offset = 0;
  while (offset < source.length) {
    const remainder = source.slice(offset);
    const whitespace = /^\s+/u.exec(remainder);
    if (whitespace) { offset += whitespace[0].length; continue; }
    const number = /^(?:0|[1-9][0-9]*)/u.exec(remainder);
    if (number) { result.push({ type: 'number', value: Number(number[0]) }); offset += number[0].length; continue; }
    if (remainder[0] === 'n') { result.push({ type: 'n' }); offset += 1; continue; }
    const operator = /^(?:\|\||&&|==|!=|<=|>=|[?:()!+*/%<>-])/u.exec(remainder);
    if (!operator) invalid('The MO plural expression is invalid.');
    result.push({ type: 'operator', value: operator[0] });
    offset += operator[0].length;
    if (result.length > 100) invalid('The MO plural expression is invalid.');
  }
  return [...result, { type: 'end' }];
}

function calculate(operator: string, left: number, right: number): number {
  if (operator === '||') return left || right ? 1 : 0;
  if (operator === '&&') return left && right ? 1 : 0;
  if (operator === '==') return left === right ? 1 : 0;
  if (operator === '!=') return left !== right ? 1 : 0;
  if (operator === '<') return left < right ? 1 : 0;
  if (operator === '<=') return left <= right ? 1 : 0;
  if (operator === '>') return left > right ? 1 : 0;
  if (operator === '>=') return left >= right ? 1 : 0;
  if (operator === '+') return left + right;
  if (operator === '-') return left - right;
  if (operator === '*') return left * right;
  if (operator === '/') return right === 0 ? 0 : Math.trunc(left / right);
  if (operator === '%') return right === 0 ? 0 : left % right;
  return invalid('The MO plural expression is invalid.');
}

export class InvalidMOError extends Error {}
function invalid(message: string): never { throw new InvalidMOError(message); }
