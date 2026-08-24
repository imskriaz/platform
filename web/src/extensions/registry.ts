import {
  createSiteExtensionPackage,
  createSiteExtensionRegistry,
} from '@alumnicommons/ui/site-theme';
import { createElement, type ReactNode } from 'react';

function FormsShortcode({ attributes, children, context }: { attributes: Readonly<Record<string, string>>; children: ReactNode; context: { siteHref?: (path: string) => string } }) {
  const slug = attributes.slug?.trim();
  if (!slug || !/^[a-z0-9][a-z0-9-]{0,63}$/u.test(slug)) return null;
  const label = attributes.label?.trim() || (typeof children === 'string' && children.trim()) || 'Open form';
  const path = `/forms/${encodeURIComponent(slug)}`;
  return createElement('a', {
    href: context.siteHref?.(path) ?? path,
    className: 'font-semibold text-teal-700 underline underline-offset-2 hover:text-teal-900',
    children: label,
  });
}

export const siteExtensionRegistry = createSiteExtensionRegistry([
  createSiteExtensionPackage('forms', (api) => {
    api.add_menu_page('Forms', 'Forms', 'forms.definitions', 'forms', undefined, 'forms', 30);
    api.add_shortcode({ tag: 'forms.registration', render: FormsShortcode });
  }),
]);
