import {
  createSitePlugin,
  createSiteExtensionRegistry,
} from '@alumnicommons/ui/site-theme';
import { createElement, type ReactNode } from 'react';
function FormsShortcode({ attributes, children, context }: { attributes: Readonly<Record<string, string>>; children: ReactNode; context: { siteHref?: (path: string) => string } }) {
  const formId = attributes.id?.trim();
  if (!formId || !/^[1-9][0-9]*$/u.test(formId)) return null;
  const label = attributes.label?.trim() || (typeof children === 'string' && children.trim()) || 'Open form';
  const path = `/forms/${encodeURIComponent(formId)}`;
  return createElement('a', {
    href: context.siteHref?.(path) ?? path,
    className: 'font-semibold text-teal-700 underline underline-offset-2 hover:text-teal-900',
    children: label,
  });
}

export const siteExtensionRegistry = createSiteExtensionRegistry([
  createSitePlugin('forms', (api) => {
    api.add_menu_page('Forms', 'Forms', 'forms.definitions', 'forms', undefined, 'forms', 30);
    api.add_shortcode({ tag: 'forms.registration', render: FormsShortcode });
  }),
]);
