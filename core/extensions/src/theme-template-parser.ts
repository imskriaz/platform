export const TEMPLATE_SOURCE_LIMIT = 64 * 1024;
export const TEMPLATE_NODE_LIMIT = 4_096;
export const TEMPLATE_DIRECTIVE_LIMIT = 4_096;
export const TEMPLATE_DEPTH_LIMIT = 128;

export type TemplatePrimitive = string | number | boolean | null | undefined;

export type TemplateArgument =
  | Readonly<{ kind: 'path'; path: string }>
  | Readonly<{ kind: 'literal'; value: TemplatePrimitive }>;

export type TemplateExpression =
  | Readonly<{ kind: 'path'; path: string }>
  | Readonly<{ kind: 'helper'; name: string; arguments: readonly TemplateArgument[] }>;

export type TextTemplateNode =
  | Readonly<{ kind: 'text'; value: string }>
  | Readonly<{ kind: 'expression'; expression: TemplateExpression }>;

/** Plain text preserves markup and @ characters; only {{ expressions }} are interpreted. */
export function compileTextTemplateSource(source: string, references?: Readonly<{
  paths: readonly string[];
  lookupHelpers: Readonly<Record<string, ReadonlySet<string> | undefined>>;
}>): readonly TextTemplateNode[] {
  if (typeof source !== 'string' || source.length > TEMPLATE_SOURCE_LIMIT)
    throw new TypeError(`Template source must not exceed ${TEMPLATE_SOURCE_LIMIT} characters.`);
  const nodes: TextTemplateNode[] = [];
  let cursor = 0;
  const append = (node: TextTemplateNode) => {
    if (nodes.length >= TEMPLATE_NODE_LIMIT) throw new TypeError(`Template may contain at most ${TEMPLATE_NODE_LIMIT} nodes.`);
    nodes.push(Object.freeze(node));
  };
  while (cursor < source.length) {
    const start = source.indexOf('{{', cursor);
    if (start < 0) {
      append({ kind: 'text', value: source.slice(cursor) });
      break;
    }
    if (start > cursor) append({ kind: 'text', value: source.slice(cursor, start) });
    const end = source.indexOf('}}', start + 2);
    if (end < 0) throw new TypeError('Template expression is not closed.');
    const expression = parseExpression(source.slice(start + 2, end));
    if (references) {
      if (expression.kind === 'path') {
        if (!references.paths.includes(expression.path)) throw new TypeError('Unknown text template path.');
      } else {
        const argument = expression.arguments[0];
        if (!Object.hasOwn(references.lookupHelpers, expression.name) || expression.arguments.length !== 1 || argument?.kind !== 'literal' || typeof argument.value !== 'string')
          throw new TypeError('Invalid text template lookup.');
        const keys = references.lookupHelpers[expression.name];
        if (keys && !keys.has(argument.value)) throw new TypeError('Unknown text template lookup key.');
      }
    }
    append({ kind: 'expression', expression });
    cursor = end + 2;
  }
  return Object.freeze(nodes);
}

/** Callers supply authorized flat paths and trusted pure helpers; values are never reparsed. */
export function renderTextTemplate(nodes: readonly TextTemplateNode[], configuration: Readonly<{
  values: Readonly<Record<string, TemplatePrimitive>>;
  helpers?: Readonly<Record<string, (...argumentsList: TemplatePrimitive[]) => TemplatePrimitive>>;
  maximumOutputLength?: number;
}>): string {
  const maximum = configuration.maximumOutputLength ?? TEMPLATE_SOURCE_LIMIT;
  if (!Number.isSafeInteger(maximum) || maximum < 1 || maximum > TEMPLATE_SOURCE_LIMIT)
    throw new TypeError('Text template output limit is invalid.');
  if (nodes.length > TEMPLATE_NODE_LIMIT) throw new TypeError('Text template contains too many nodes.');
  const resolve = (path: string) => Object.hasOwn(configuration.values, path) ? configuration.values[path] : undefined;
  const parts: string[] = [];
  let length = 0;
  for (const node of nodes) {
    let value: TemplatePrimitive;
    if (node.kind === 'text') value = node.value;
    else if (node.kind === 'expression') {
      const expression = node.expression;
      if (expression.kind === 'path') value = resolve(expression.path);
      else {
        const helper = configuration.helpers && Object.hasOwn(configuration.helpers, expression.name) ? configuration.helpers[expression.name] : undefined;
        if (!helper || expression.arguments.length > 16) throw new TypeError(`Text template helper ${expression.name} is not registered or has too many arguments.`);
        value = helper(...expression.arguments.map((argument) => argument.kind === 'path' ? resolve(argument.path) : argument.value));
      }
    } else throw new TypeError('Text template node is invalid.');
    if (value !== null && value !== undefined && !['string', 'number', 'boolean'].includes(typeof value))
      throw new TypeError('Text template values must be primitives.');
    if (typeof value === 'number' && !Number.isFinite(value)) throw new TypeError('Text template numbers must be finite.');
    const part = value === null || value === undefined ? '' : String(value);
    length += part.length;
    if (length > maximum) throw new TypeError('Text template output is too large.');
    parts.push(part);
  }
  return parts.join('');
}

export type TemplateNode =
  | Readonly<{ kind: 'text'; value: string }>
  | Readonly<{ kind: 'element'; tag: string; attributes: Readonly<Record<string, string | true>>; children: readonly TemplateNode[] }>
  | Readonly<{ kind: 'expression'; expression: TemplateExpression }>
  | Readonly<{ kind: 'condition'; expression: TemplateExpression; negate: boolean; children: readonly TemplateNode[] }>
  | Readonly<{ kind: 'each'; path: string; alias: string; children: readonly TemplateNode[] }>
  | Readonly<{ kind: 'slot'; name: string }>
  | Readonly<{ kind: 'include'; name: string }>
  | Readonly<{ kind: 'yield'; name: string }>;

export type CompiledTemplate = Readonly<{
  nodes: readonly TemplateNode[];
  extends?: string;
  sections: Readonly<Record<string, readonly TemplateNode[]>>;
}>;

export function compileTemplateRegistrySources(configuration: Readonly<{
  templates: Readonly<Record<string, string>>;
  helpers?: readonly string[];
  slots?: readonly string[];
}>): ReadonlyMap<string, CompiledTemplate> {
  const templates = new Map<string, CompiledTemplate>();
  for (const [name, source] of Object.entries(configuration.templates)) {
    assertRegistryName(name, 'Template');
    if (templates.has(name)) throw new TypeError(`Template ${name} is registered more than once.`);
    templates.set(name, compileTemplateSource(source));
  }
  const helpers = new Set(configuration.helpers ?? []);
  const slots = new Set(configuration.slots ?? []);
  for (const name of helpers) assertRegistryName(name, 'Template helper');
  for (const name of slots) assertRegistryName(name, 'Template slot');
  validateRegistryReferences(templates, helpers, slots);
  return templates;
}

type RawElement = {
  tag: string;
  attributes: Record<string, string | true>;
  children: RawNode[];
};
type RawNode = string | RawElement;

const namePattern = /^[a-z][a-z0-9.-]{0,63}$/u;
const pathPattern = /^[a-z][a-zA-Z0-9_]*(?:\.[a-z][a-zA-Z0-9_]*)*$/u;
const aliasPattern = /^[a-z][a-zA-Z0-9_]{0,31}$/u;
const safeTags = new Set([
  'article', 'aside', 'blockquote', 'br', 'dd', 'div', 'dl', 'dt', 'em',
  'figcaption', 'figure', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'header', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'section', 'small', 'span',
  'strong', 'time', 'ul',
]);
const voidTags = new Set(['br', 'hr']);
const controlTags = new Set([
  'platform-expression', 'platform-if', 'platform-unless', 'platform-each',
  'platform-slot', 'platform-include', 'platform-yield',
]);

export function compileTemplateSource(source: string): CompiledTemplate {
  if (typeof source !== 'string' || source.length > TEMPLATE_SOURCE_LIMIT)
    throw new TypeError(`Template source must not exceed ${TEMPLATE_SOURCE_LIMIT} characters.`);
  const layout = extractLayout(source);
  if (layout) {
    const sections = extractSections(layout.body);
    if (Object.keys(sections).length === 0)
      throw new TypeError('A template with @extends must declare at least one @section.');
    return Object.freeze({
      nodes: Object.freeze([]),
      extends: layout.name,
      sections: Object.freeze(Object.fromEntries(
        Object.entries(sections).map(([name, body]) => [name, compileFragment(body)]),
      )),
    });
  }
  if (/@(?:section|endsection|extends)\b/u.test(source))
    throw new TypeError('Template layout directives are malformed or misplaced.');
  return Object.freeze({ nodes: compileFragment(source), sections: Object.freeze({}) });
}

function validateRegistryReferences(
  templates: ReadonlyMap<string, CompiledTemplate>,
  helpers: ReadonlySet<string>,
  slotModes: ReadonlySet<string>,
): void {
  const graph = new Map<string, Set<string>>();
  const yields = new Map<string, Set<string>>();
  for (const [name, template] of templates) {
    const references = new Set<string>();
    const slots = new Set<string>();
    const templateYields = new Set<string>();
    if (template.extends) references.add(template.extends);
    collectRegistryReferences(template.nodes, references, helpers, slots, templateYields);
    for (const nodes of Object.values(template.sections)) collectRegistryReferences(nodes, references, helpers, slots, templateYields);
    for (const slot of slots) if (!slotModes.has(slot)) throw new TypeError(`Template ${name} references undeclared slot ${slot}.`);
    for (const reference of references) if (!templates.has(reference)) throw new TypeError(`Template ${name} references unregistered template ${reference}.`);
    graph.set(name, references);
    yields.set(name, templateYields);
  }
  for (const [name, template] of templates) {
    if (!template.extends) continue;
    const parentYields = yields.get(template.extends) ?? new Set<string>();
    for (const section of Object.keys(template.sections)) {
      if (!parentYields.has(section)) throw new TypeError(`Template ${name} declares section ${section} but layout ${template.extends} does not yield it.`);
    }
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (name: string) => {
    if (visiting.has(name)) throw new TypeError(`Template ${name} creates a layout or partial cycle.`);
    if (visited.has(name)) return;
    visiting.add(name);
    for (const reference of graph.get(name) ?? []) visit(reference);
    visiting.delete(name);
    visited.add(name);
  };
  for (const name of graph.keys()) visit(name);
}

function collectRegistryReferences(
  nodes: readonly TemplateNode[],
  references: Set<string>,
  helpers: ReadonlySet<string>,
  slots: Set<string>,
  yields: Set<string>,
): void {
  for (const node of nodes) {
    if (node.kind === 'include') references.add(node.name);
    if (node.kind === 'slot') slots.add(node.name);
    if (node.kind === 'yield') yields.add(node.name);
    if ((node.kind === 'expression' || node.kind === 'condition')
      && node.expression.kind === 'helper' && !helpers.has(node.expression.name)) {
      throw new TypeError(`Template helper ${node.expression.name} is not registered.`);
    }
    if ('children' in node) collectRegistryReferences(node.children, references, helpers, slots, yields);
  }
}

function assertRegistryName(name: string, label: string): void {
  if (!namePattern.test(name)) throw new TypeError(`${label} name ${name} is invalid.`);
}

function compileFragment(source: string): readonly TemplateNode[] {
  const processed = preprocessDirectives(source);
  if (processed.expressions.length > TEMPLATE_DIRECTIVE_LIMIT)
    throw new TypeError(`Template may contain at most ${TEMPLATE_DIRECTIVE_LIMIT} expressions or directives.`);
  const raw = parseMarkup(processed.markup);
  const counter = { value: 0 };
  const nodes = raw.map((node) => transformNode(node, processed.expressions, counter, 0));
  return Object.freeze(nodes);
}

function extractLayout(source: string): { name: string; body: string } | undefined {
  const match = /^\s*@extends\(\s*(['"])([a-z][a-z0-9.-]{0,63})\1\s*\)/u.exec(source);
  if (!match) return undefined;
  return { name: match[2]!, body: source.slice(match[0].length) };
}

function extractSections(source: string): Record<string, string> {
  const sections: Record<string, string> = {};
  const pattern = /@section\(\s*(['"])([a-z][a-z0-9.-]{0,63})\1\s*\)([\s\S]*?)@endsection\b/gu;
  let cursor = 0;
  for (const match of source.matchAll(pattern)) {
    const index = match.index;
    if (source.slice(cursor, index).trim())
      throw new TypeError('Only @section blocks may follow @extends.');
    const name = match[2]!;
    if (Object.hasOwn(sections, name)) throw new TypeError(`Template section ${name} is declared more than once.`);
    sections[name] = match[3]!;
    cursor = index + match[0].length;
  }
  if (source.slice(cursor).trim()) throw new TypeError('Only @section blocks may follow @extends.');
  return sections;
}

function preprocessDirectives(source: string): { markup: string; expressions: readonly TemplateExpression[] } {
  const expressions: TemplateExpression[] = [];
  const blocks: Array<{ kind: 'condition'; expression: number; negate: boolean; seenElse: boolean } | { kind: 'each' }> = [];
  let markup = '';
  let cursor = 0;
  let inTag = false;
  let tokenCount = 0;
  while (cursor < source.length) {
    const expressionStart = source.indexOf('{{', cursor);
    const atStart = source.indexOf('@', cursor);
    const index = expressionStart < 0 ? atStart : atStart < 0 ? expressionStart : Math.min(expressionStart, atStart);
    if (index < 0) break;
    for (let position = cursor; position < index; position += 1) {
      if (source[position] === '<') inTag = true;
      else if (source[position] === '>') inTag = false;
    }
    if (inTag) throw new TypeError('Template directives are not allowed inside HTML tags.');
    markup += source.slice(cursor, index);
    tokenCount += 1;
    if (tokenCount > TEMPLATE_DIRECTIVE_LIMIT) throw new TypeError(`Template may contain at most ${TEMPLATE_DIRECTIVE_LIMIT} expressions or directives.`);
    if (index === expressionStart) {
      const end = source.indexOf('}}', index + 2);
      if (end < 0) throw new TypeError('Template expression is not closed.');
      const expression = parseExpression(source.slice(index + 2, end));
      const expressionIndex = expressions.push(expression) - 1;
      markup += `<platform-expression data-expression="${expressionIndex}"></platform-expression>`;
      cursor = end + 2;
      continue;
    }
    const closing = /^@(else|endif|endforeach)\b/u.exec(source.slice(index));
    if (closing) {
      const end = closing[1]!;
      const block = blocks.at(-1);
      if (end === 'else') {
        if (!block || block.kind !== 'condition') throw new TypeError('@else must belong to @if or @unless.');
        if (block.seenElse) throw new TypeError('A template condition may contain only one @else.');
        markup += `</platform-${block.negate ? 'unless' : 'if'}><platform-${block.negate ? 'if' : 'unless'} data-expression="${block.expression}">`;
        block.negate = !block.negate;
        block.seenElse = true;
      } else if (end === 'endif') {
        if (!block || block.kind !== 'condition') throw new TypeError('@endif must close @if or @unless.');
        blocks.pop();
        markup += `</platform-${block.negate ? 'unless' : 'if'}>`;
      } else {
        if (!block || block.kind !== 'each') throw new TypeError('@endforeach must close @foreach.');
        blocks.pop();
        markup += '</platform-each>';
      }
      cursor = index + closing[0].length;
      continue;
    }
    const opening = /^@(if|unless|foreach|slot|include|yield)\s*\(/u.exec(source.slice(index));
    if (opening) {
      const directive = opening[1]!;
      const argumentStart = index + opening[0].length;
      const balanced = readBalancedArgument(source, argumentStart);
      const argument = balanced.value.trim();
      if (directive === 'if' || directive === 'unless') {
        const expressionIndex = expressions.push(parseExpression(argument)) - 1;
        const negate = directive === 'unless';
        blocks.push({ kind: 'condition', expression: expressionIndex, negate, seenElse: false });
        markup += `<platform-${directive} data-expression="${expressionIndex}">`;
      } else if (directive === 'foreach') {
        const each = /^([a-z][a-zA-Z0-9_]*(?:\.[a-z][a-zA-Z0-9_]*)*)\s+as\s+([a-z][a-zA-Z0-9_]{0,31})$/u.exec(argument);
        if (!each) throw new TypeError('@foreach expects “path as item”.');
        blocks.push({ kind: 'each' });
        markup += `<platform-each data-path="${each[1]}" data-as="${each[2]}">`;
      } else {
        const name = parseQuotedName(argument, directive);
        markup += `<platform-${directive} data-name="${name}"></platform-${directive}>`;
      }
      cursor = balanced.end + 1;
      continue;
    }
    cursor = index + 1;
  }
  markup += source.slice(cursor);
  if (blocks.length > 0) throw new TypeError('Template control directive is not closed.');
  if (/\{\{|@(if|unless|foreach|slot|include|yield|else|endif|endforeach)\b/u.test(markup))
    throw new TypeError('Template directive is malformed.');
  return { markup, expressions: Object.freeze(expressions) };
}

function readBalancedArgument(source: string, openingIndex: number): { value: string; end: number } {
  let depth = 1;
  let quote = '';
  for (let index = openingIndex; index < source.length; index += 1) {
    const character = source[index]!;
    if (quote) {
      if (character === quote && source[index - 1] !== '\\') quote = '';
      continue;
    }
    if (character === '"' || character === "'") quote = character;
    else if (character === '(') {
      depth += 1;
      if (depth > 8) throw new TypeError('Template directive nesting is too deep.');
    } else if (character === ')' && --depth === 0) {
      return { value: source.slice(openingIndex, index), end: index };
    }
  }
  if (quote) throw new TypeError('Template directive string argument is not closed.');
  throw new TypeError('Template directive argument is not closed.');
}

function parseExpression(source: string): TemplateExpression {
  const value = source.trim();
  if (pathPattern.test(value)) return Object.freeze({ kind: 'path', path: value });
  const helper = /^([a-z][a-z0-9.-]{0,63})\((.*)\)$/u.exec(value);
  if (!helper) throw new TypeError(`Template expression “${value}” is invalid.`);
  const argumentsList = splitArguments(helper[2]!).map(parseArgument);
  if (argumentsList.length > 16) throw new TypeError('Template helpers accept at most 16 arguments.');
  return Object.freeze({ kind: 'helper', name: helper[1]!, arguments: Object.freeze(argumentsList) });
}

function splitArguments(source: string): string[] {
  if (!source.trim()) return [];
  const result: string[] = [];
  let quote = '';
  let start = 0;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]!;
    if (quote) {
      if (character === quote && source[index - 1] !== '\\') quote = '';
    } else if (character === '"' || character === "'") quote = character;
    else if (character === ',') {
      result.push(source.slice(start, index).trim());
      start = index + 1;
    }
  }
  if (quote) throw new TypeError('Template helper string argument is not closed.');
  result.push(source.slice(start).trim());
  if (result.some((item) => !item)) throw new TypeError('Template helper arguments cannot be empty.');
  return result;
}

function parseArgument(source: string): TemplateArgument {
  if ((source.startsWith("'") && source.endsWith("'")) || (source.startsWith('"') && source.endsWith('"')))
    return Object.freeze({ kind: 'literal', value: source.slice(1, -1).replace(/\\(['"\\])/gu, '$1') });
  if (source === 'true' || source === 'false') return Object.freeze({ kind: 'literal', value: source === 'true' });
  if (source === 'null') return Object.freeze({ kind: 'literal', value: null });
  if (pathPattern.test(source)) return Object.freeze({ kind: 'path', path: source });
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(source)) {
    const number = Number(source);
    if (!Number.isFinite(number)) throw new TypeError(`Template helper argument “${source}” is not finite.`);
    return Object.freeze({ kind: 'literal', value: number });
  }
  throw new TypeError(`Template helper argument “${source}” is invalid.`);
}

function parseQuotedName(source: string, directive: string): string {
  const match = /^(['"])([a-z][a-z0-9.-]{0,63})\1$/u.exec(source);
  if (!match) throw new TypeError(`@${directive} expects a quoted registered name.`);
  return match[2]!;
}

function parseMarkup(source: string): RawNode[] {
  const roots: RawNode[] = [];
  const stack: RawElement[] = [];
  let cursor = 0;
  const children = () => stack.at(-1)?.children ?? roots;
  while (cursor < source.length) {
    if (source.startsWith('<!--', cursor)) {
      const end = source.indexOf('-->', cursor + 4);
      if (end < 0) throw new TypeError('Template comment is not closed.');
      cursor = end + 3;
      continue;
    }
    if (source[cursor] !== '<') {
      const end = source.indexOf('<', cursor);
      const value = source.slice(cursor, end < 0 ? source.length : end);
      if (value) children().push(value);
      cursor = end < 0 ? source.length : end;
      continue;
    }
    const end = source.indexOf('>', cursor + 1);
    if (end < 0) throw new TypeError('Template HTML tag is not closed.');
    const token = source.slice(cursor, end + 1);
    const closing = /^<\/([a-z][a-z0-9-]*)\s*>$/u.exec(token);
    if (closing) {
      const current = stack.pop();
      if (!current || current.tag !== closing[1]) throw new TypeError(`Template closing tag ${closing[1]} is misplaced.`);
      cursor = end + 1;
      continue;
    }
    const opening = /^<([a-z][a-z0-9-]*)([\s\S]*?)(\/?)>$/u.exec(token);
    if (!opening) throw new TypeError(`Template HTML token “${token.slice(0, 40)}” is invalid.`);
    const tag = opening[1]!;
    if (!safeTags.has(tag) && !controlTags.has(tag)) throw new TypeError(`Template tag ${tag} is not allowed.`);
    const element: RawElement = { tag, attributes: parseAttributes(opening[2]!), children: [] };
    children().push(element);
    const selfClosing = opening[3] === '/' || voidTags.has(tag);
    if (!selfClosing) {
      if (stack.length >= TEMPLATE_DEPTH_LIMIT) throw new TypeError(`Template markup exceeds the ${TEMPLATE_DEPTH_LIMIT}-level depth limit.`);
      stack.push(element);
    }
    cursor = end + 1;
  }
  if (stack.length > 0) throw new TypeError(`Template tag ${stack.at(-1)!.tag} is not closed.`);
  return roots;
}

function parseAttributes(source: string): Record<string, string | true> {
  const attributes: Record<string, string | true> = {};
  const pattern = /\s*([a-zA-Z][a-zA-Z0-9:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/gy;
  let cursor = 0;
  while (cursor < source.length) {
    if (!source.slice(cursor).trim()) break;
    pattern.lastIndex = cursor;
    const match = pattern.exec(source);
    if (!match || match.index !== cursor || pattern.lastIndex === cursor) throw new TypeError('Template attribute syntax is invalid.');
    const name = match[1]!.toLowerCase();
    if (Object.hasOwn(attributes, name)) throw new TypeError(`Template attribute ${name} is repeated.`);
    if (!safeAttribute(name)) throw new TypeError(`Template attribute ${name} is not allowed.`);
    const value = match[2] ?? match[3];
    if (value === undefined && name !== 'hidden') throw new TypeError(`Template attribute ${name} requires a quoted value.`);
    attributes[name] = value ?? true;
    cursor = pattern.lastIndex;
  }
  return attributes;
}

function safeAttribute(name: string): boolean {
  if (name.startsWith('on') || name === 'style' || name === 'href' || name === 'src' || name === 'srcdoc') return false;
  return ['class', 'id', 'role', 'title', 'tabindex', 'hidden', 'datetime'].includes(name)
    || name.startsWith('aria-') || name.startsWith('data-');
}

function transformNode(node: RawNode, expressions: readonly TemplateExpression[], counter: { value: number }, depth: number): TemplateNode {
  counter.value += 1;
  if (counter.value > TEMPLATE_NODE_LIMIT) throw new TypeError(`Template may contain at most ${TEMPLATE_NODE_LIMIT} nodes.`);
  if (depth > TEMPLATE_DEPTH_LIMIT) throw new TypeError(`Template markup exceeds the ${TEMPLATE_DEPTH_LIMIT}-level depth limit.`);
  if (typeof node === 'string') return Object.freeze({ kind: 'text', value: decodeEntities(node) });
  const children = Object.freeze(node.children.map((child) => transformNode(child, expressions, counter, depth + 1)));
  if (safeTags.has(node.tag)) return Object.freeze({ kind: 'element', tag: node.tag, attributes: Object.freeze({ ...node.attributes }), children });
  if (children.length > 0) {
    if (!['platform-if', 'platform-unless', 'platform-each'].includes(node.tag))
      throw new TypeError(`Template control ${node.tag} cannot have children.`);
  }
  if (node.tag === 'platform-expression') return Object.freeze({ kind: 'expression', expression: expressionAttribute(node, expressions) });
  if (node.tag === 'platform-if' || node.tag === 'platform-unless') return Object.freeze({ kind: 'condition', expression: expressionAttribute(node, expressions), negate: node.tag === 'platform-unless', children });
  if (node.tag === 'platform-each') {
    const path = stringAttribute(node, 'data-path');
    const alias = stringAttribute(node, 'data-as');
    if (!pathPattern.test(path) || !aliasPattern.test(alias)) throw new TypeError('Template loop metadata is invalid.');
    return Object.freeze({ kind: 'each', path, alias, children });
  }
  const name = stringAttribute(node, 'data-name');
  if (!namePattern.test(name)) throw new TypeError(`Template control name ${name} is invalid.`);
  if (node.tag === 'platform-slot') return Object.freeze({ kind: 'slot', name });
  if (node.tag === 'platform-include') return Object.freeze({ kind: 'include', name });
  return Object.freeze({ kind: 'yield', name });
}

function expressionAttribute(node: RawElement, expressions: readonly TemplateExpression[]): TemplateExpression {
  const value = stringAttribute(node, 'data-expression');
  if (!/^\d+$/u.test(value)) throw new TypeError('Template expression reference is invalid.');
  const expression = expressions[Number(value)];
  if (!expression) throw new TypeError('Template expression reference is missing.');
  return expression;
}

function stringAttribute(node: RawElement, name: string): string {
  const value = node.attributes[name];
  if (typeof value !== 'string') throw new TypeError(`Template control ${node.tag} requires ${name}.`);
  return value;
}

function decodeEntities(value: string): string {
  return value.replace(/&(?:amp|lt|gt|quot|#39|#x27);/gu, (entity) => {
    switch (entity) {
      case '&amp;': return '&';
      case '&lt;': return '<';
      case '&gt;': return '>';
      case '&quot;': return '"';
      default: return "'";
    }
  });
}
