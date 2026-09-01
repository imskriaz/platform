import {
  createSitePlugin,
  createSiteExtensionRegistry,
  type ThemeWidgetContribution,
} from '@platform/ui/site-theme';
import { Bell } from 'lucide-react';
import { createElement, type ReactNode } from 'react';
import { usePublicLocalization } from '../components/PublicLocalization.ts';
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

export type SiteWidgetDefinition = ThemeWidgetContribution & Readonly<{
  label: string;
  description: string;
}>;

export const siteWidgets = Object.freeze([
  {
    key: 'core.important',
    sidebarId: 'member.right',
    label: 'Important links',
    description: 'A compact link to recent notifications.',
    render: ImportantLinksWidget,
  },
] satisfies readonly SiteWidgetDefinition[]);

export const siteExtensionRegistry = createSiteExtensionRegistry([
  createSitePlugin('core', (api) => {
    for (const widget of siteWidgets) api.platform_register_sidebar_widget(widget);
  }),
  createSitePlugin('forms', (api) => {
    api.add_menu_page('Forms', 'Forms', 'forms.definitions', 'forms', undefined, 'forms', 30);
    api.add_shortcode({ tag: 'forms.registration', render: FormsShortcode });
  }),
  createSitePlugin('profile', (api) => {
    api.add_navigation_item({
      key: 'profile.members',
      href: '/members',
      label: 'Members',
      slot: 'primary',
      surfaces: ['member'],
      priority: 20,
    });
  }),
]);

function ImportantLinksWidget({ context }: { context: { siteHref?: (path: string) => string } }) {
  const { translate: __ } = usePublicLocalization();
  return createElement('section', { className: 'rounded-[var(--site-card-radius)] border border-[var(--site-border)] bg-[var(--site-surface)] p-[var(--site-card-padding)]' },
    createElement('h2', { className: 'text-sm font-bold' }, __('Important')),
    createElement('a', { href: context.siteHref?.('/notifications') ?? '/notifications', className: 'mt-2 flex gap-3 border-t border-[var(--site-border)] py-3' },
      createElement('span', { className: 'mt-0.5 size-4 shrink-0 text-[var(--site-link)]' }, createElement(Bell, { size: 16, 'aria-hidden': true })),
      createElement('span', null,
        createElement('strong', { className: 'block text-sm' }, __('Notifications')),
        createElement('span', { className: 'block text-xs leading-5 text-[var(--site-muted-text)]' }, __('Review recent activity')),
      ),
    ),
  );
}
