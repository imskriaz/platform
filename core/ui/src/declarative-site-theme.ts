import { parseDeclarativeThemeRuntimeSnapshot } from '@platform/extensions/declarative-theme';
import { createElement, type CSSProperties } from 'react';
import { composeSiteTheme, type SiteThemeDefinition } from './site-theme.ts';
import { createTemplateRegistry } from './theme-template.ts';

const REQUIRED_THEME_TEMPLATES = Object.freeze([
  'index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found',
]);

export function createDeclarativeSiteTheme(
  value: unknown,
  base: SiteThemeDefinition,
  expectedKey?: string,
): SiteThemeDefinition {
  const snapshot = parseDeclarativeThemeRuntimeSnapshot(value);
  if (expectedKey && snapshot.key !== expectedKey) {
    throw new Error('The active Theme asset key does not match the resolved Site Theme.');
  }
  if (snapshot.slotApiVersion !== base.slotApiVersion) {
    throw new Error('The active Theme slot API is unsupported.');
  }
  const templates = createTemplateRegistry({
    templates: snapshot.templates,
    slots: { content: 'required' },
  });
  for (const name of REQUIRED_THEME_TEMPLATES) {
    if (!templates.names().includes(name)) throw new Error(`The active Theme does not provide required template ${name}.`);
  }
  const style = Object.freeze({ ...snapshot.customProperties }) as CSSProperties;
  const Root: SiteThemeDefinition['Root'] = ({ children, surface }) => createElement('div', {
    className: 'flex min-h-screen flex-col bg-[var(--site-background)] text-[var(--site-text)]',
    'data-site-surface': surface,
    'data-site-theme': snapshot.key,
    style,
  }, children);
  const Home: SiteThemeDefinition['Home'] = (props) => templates.render('index', {
    slots: { content: createElement(base.Home, props) },
  });
  const Page: SiteThemeDefinition['Page'] = ({ template = 'page', ...props }) => templates.render(template, {
    slots: { content: createElement(base.Page, props) },
  });
  return composeSiteTheme(base, {
    key: snapshot.key,
    slotApiVersion: snapshot.slotApiVersion,
    Root,
    Home,
    Page,
  });
}
