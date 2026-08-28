import { Fragment, createElement, type ReactNode } from 'react';
import {
  compileTemplateSource,
  type CompiledTemplate,
  type TemplateArgument,
  type TemplateExpression,
  type TemplateNode,
  type TemplatePrimitive,
} from './theme-template-parser.ts';

const MAX_TEMPLATES = 128;
const MAX_HELPERS = 64;
const MAX_LOOP_ITEMS = 100;
const MAX_RENDER_DEPTH = 24;
const MAX_RENDER_NODES = 20_000;
const MAX_RENDER_TEXT = 256 * 1024;
const MAX_HELPER_RESULT = 4_096;
const namePattern = /^[a-z][a-z0-9.-]{0,63}$/u;

export type TemplateValue = TemplatePrimitive | readonly TemplateValue[] | TemplateData;
export interface TemplateData { readonly [key: string]: TemplateValue }
export type TemplateHelper = (...argumentsList: readonly TemplatePrimitive[]) => TemplatePrimitive;
export type TemplateSlots = Readonly<Record<string, ReactNode>>;
export type TemplateSlotMode = 'required' | 'optional';

export type TemplateRegistry = Readonly<{
  names(): readonly string[];
  render(name: string, options?: Readonly<{ data?: TemplateData; slots?: TemplateSlots }>): ReactNode;
}>;

type RenderSection = Readonly<{ nodes: readonly TemplateNode[]; scope: Scope }>;
type Scope = Readonly<Record<string, unknown>>;
type RenderState = {
  depth: number;
  nodes: number;
  text: number;
  sections: Readonly<Record<string, RenderSection>>;
  slots: TemplateSlots;
  slotModes: ReadonlyMap<string, TemplateSlotMode>;
};

export function createTemplateRegistry(configuration: Readonly<{
  templates: Readonly<Record<string, string>>;
  helpers?: Readonly<Record<string, TemplateHelper>>;
  slots?: Readonly<Record<string, TemplateSlotMode>>;
}>): TemplateRegistry {
  const entries = Object.entries(configuration.templates);
  const helperEntries = Object.entries(configuration.helpers ?? {});
  if (entries.length === 0 || entries.length > MAX_TEMPLATES)
    throw new TypeError(`A template registry requires 1 to ${MAX_TEMPLATES} templates.`);
  if (helperEntries.length > MAX_HELPERS)
    throw new TypeError(`A template registry supports at most ${MAX_HELPERS} helpers.`);

  const templates = new Map<string, CompiledTemplate>();
  for (const [name, source] of entries) {
    assertName(name, 'Template');
    if (templates.has(name)) throw new TypeError(`Template ${name} is registered more than once.`);
    templates.set(name, compileTemplateSource(source));
  }
  const helpers = new Map<string, TemplateHelper>();
  for (const [name, helper] of helperEntries) {
    assertName(name, 'Template helper');
    if (typeof helper !== 'function') throw new TypeError(`Template helper ${name} must be a function.`);
    helpers.set(name, helper);
  }
  const slotModes = new Map<string, TemplateSlotMode>();
  for (const [name, mode] of Object.entries(configuration.slots ?? {})) {
    assertName(name, 'Template slot');
    if (mode !== 'required' && mode !== 'optional') throw new TypeError(`Template slot ${name} has an invalid mode.`);
    slotModes.set(name, mode);
  }

  validateReferences(templates, helpers, slotModes);
  const names = Object.freeze([...templates.keys()]);
  return Object.freeze({
    names: () => names,
    render(name, options = {}) {
      const template = templates.get(name);
      if (!template) throw new TypeError(`Template ${name} is not registered.`);
      const state: RenderState = {
        depth: 0,
        nodes: 0,
        text: 0,
        sections: Object.freeze({}),
        slots: Object.freeze({ ...(options.slots ?? {}) }),
        slotModes,
      };
      const scope = Object.freeze({ ...(options.data ?? {}) });
      return renderTemplate(name, template, scope, state, templates, helpers);
    },
  });
}

function renderTemplate(
  name: string,
  template: CompiledTemplate,
  scope: Scope,
  state: RenderState,
  templates: ReadonlyMap<string, CompiledTemplate>,
  helpers: ReadonlyMap<string, TemplateHelper>,
  suppliedSections: Readonly<Record<string, RenderSection>> = state.sections,
): ReactNode {
  enter(state, `template ${name}`);
  try {
    if (template.extends) {
      const sections: Record<string, RenderSection> = {};
      for (const [sectionName, nodes] of Object.entries(template.sections)) sections[sectionName] = Object.freeze({ nodes, scope });
      const parent = templates.get(template.extends)!;
      return renderTemplate(
        template.extends,
        parent,
        scope,
        state,
        templates,
        helpers,
        Object.freeze({ ...sections, ...suppliedSections }),
      );
    }
    const previousSections = state.sections;
    state.sections = suppliedSections;
    try {
      return renderNodes(template.nodes, scope, state, templates, helpers, name);
    } finally {
      state.sections = previousSections;
    }
  } finally {
    state.depth -= 1;
  }
}

function renderNodes(
  nodes: readonly TemplateNode[],
  scope: Scope,
  state: RenderState,
  templates: ReadonlyMap<string, CompiledTemplate>,
  helpers: ReadonlyMap<string, TemplateHelper>,
  keyPrefix: string,
): ReactNode[] {
  return nodes.flatMap((node, index) => renderNode(node, scope, state, templates, helpers, `${keyPrefix}-${index}`));
}

function renderNode(
  node: TemplateNode,
  scope: Scope,
  state: RenderState,
  templates: ReadonlyMap<string, CompiledTemplate>,
  helpers: ReadonlyMap<string, TemplateHelper>,
  key: string,
): ReactNode[] {
  state.nodes += 1;
  if (state.nodes > MAX_RENDER_NODES) throw new TypeError(`Template render exceeds ${MAX_RENDER_NODES} nodes.`);
  switch (node.kind) {
    case 'text':
      addText(state, node.value);
      return [node.value];
    case 'expression': {
      const value = evaluateExpression(node.expression, scope, helpers);
      if (value === null || value === undefined || value === false) return [];
      const text = String(value);
      addText(state, text);
      return [text];
    }
    case 'element': {
      const properties = elementProperties(node.attributes, key);
      const children = renderNodes(node.children, scope, state, templates, helpers, key);
      return [createElement(node.tag, properties, ...children)];
    }
    case 'condition': {
      const truthy = Boolean(evaluateExpression(node.expression, scope, helpers));
      return truthy !== node.negate ? renderNodes(node.children, scope, state, templates, helpers, key) : [];
    }
    case 'each': {
      const value = resolvePath(scope, node.path);
      if (value === undefined || value === null) return [];
      if (!Array.isArray(value)) throw new TypeError(`Template loop ${node.path} must resolve to an array.`);
      if (value.length > MAX_LOOP_ITEMS) throw new TypeError(`Template loop ${node.path} exceeds ${MAX_LOOP_ITEMS} items.`);
      return value.map((item, index) => createElement(
        Fragment,
        { key: `${key}-${index}` },
        ...renderNodes(
          node.children,
          Object.freeze({ ...scope, [node.alias]: item, loop: Object.freeze({ index, iteration: index + 1, first: index === 0, last: index === value.length - 1 }) }),
          state,
          templates,
          helpers,
          `${key}-${index}`,
        ),
      ));
    }
    case 'slot':
      if (Object.hasOwn(state.slots, node.name)) return [state.slots[node.name]];
      if (state.slotModes.get(node.name) === 'required') throw new TypeError(`Required template slot ${node.name} was not supplied.`);
      return [];
    case 'include': {
      const template = templates.get(node.name)!;
      return [renderTemplate(node.name, template, scope, state, templates, helpers)];
    }
    case 'yield': {
      const section = state.sections[node.name];
      return section ? renderNodes(section.nodes, section.scope, state, templates, helpers, `${key}-${node.name}`) : [];
    }
  }
}

function evaluateExpression(expression: TemplateExpression, scope: Scope, helpers: ReadonlyMap<string, TemplateHelper>): TemplatePrimitive {
  if (expression.kind === 'path') return primitiveValue(resolvePath(scope, expression.path), expression.path);
  const helper = helpers.get(expression.name);
  if (!helper) throw new TypeError(`Template helper ${expression.name} is not registered.`);
  const argumentsList = expression.arguments.map((argument) => evaluateArgument(argument, scope));
  let result: TemplatePrimitive;
  try {
    result = helper(...argumentsList);
  } catch {
    throw new TypeError(`Template helper ${expression.name} failed.`);
  }
  const primitive = primitiveValue(result, `helper ${expression.name}`);
  if (typeof primitive === 'string' && primitive.length > MAX_HELPER_RESULT)
    throw new TypeError(`Template helper ${expression.name} result exceeds ${MAX_HELPER_RESULT} characters.`);
  return primitive;
}

function evaluateArgument(argument: TemplateArgument, scope: Scope): TemplatePrimitive {
  return argument.kind === 'literal' ? argument.value : primitiveValue(resolvePath(scope, argument.path), argument.path);
}

function primitiveValue(value: unknown, label: string): TemplatePrimitive {
  if (value === undefined || value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  throw new TypeError(`Template value ${label} must be a primitive.`);
}

function resolvePath(scope: Scope, path: string): unknown {
  let value: unknown = scope;
  for (const segment of path.split('.')) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, segment)) return undefined;
    value = (value as Record<string, unknown>)[segment];
  }
  return value;
}

function elementProperties(attributes: Readonly<Record<string, string | true>>, key: string): Record<string, string | boolean> {
  const properties: Record<string, string | boolean> = { key };
  for (const [name, value] of Object.entries(attributes)) {
    const property = name === 'class' ? 'className' : name === 'tabindex' ? 'tabIndex' : name;
    properties[property] = value;
  }
  return properties;
}

function addText(state: RenderState, value: string): void {
  state.text += value.length;
  if (state.text > MAX_RENDER_TEXT) throw new TypeError(`Template render exceeds ${MAX_RENDER_TEXT} text characters.`);
}

function enter(state: RenderState, label: string): void {
  state.depth += 1;
  if (state.depth > MAX_RENDER_DEPTH) throw new TypeError(`${label} exceeds the template render depth limit.`);
}

function validateReferences(templates: ReadonlyMap<string, CompiledTemplate>, helpers: ReadonlyMap<string, TemplateHelper>, slotModes: ReadonlyMap<string, TemplateSlotMode>): void {
  const graph = new Map<string, Set<string>>();
  const yields = new Map<string, Set<string>>();
  for (const [name, template] of templates) {
    const references = new Set<string>();
    const slots = new Set<string>();
    const templateYields = new Set<string>();
    if (template.extends) references.add(template.extends);
    collectReferences(template.nodes, references, helpers, slots, templateYields);
    for (const nodes of Object.values(template.sections)) collectReferences(nodes, references, helpers, slots, templateYields);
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

function collectReferences(nodes: readonly TemplateNode[], references: Set<string>, helpers: ReadonlyMap<string, TemplateHelper>, slots: Set<string>, yields: Set<string>): void {
  for (const node of nodes) {
    if (node.kind === 'include') references.add(node.name);
    if (node.kind === 'slot') slots.add(node.name);
    if (node.kind === 'yield') yields.add(node.name);
    if (node.kind === 'expression' || node.kind === 'condition') {
      if (node.expression.kind === 'helper' && !helpers.has(node.expression.name))
        throw new TypeError(`Template helper ${node.expression.name} is not registered.`);
    }
    if ('children' in node) collectReferences(node.children, references, helpers, slots, yields);
  }
}

function assertName(name: string, label: string): void {
  if (!namePattern.test(name)) throw new TypeError(`${label} name ${name} is invalid.`);
}
