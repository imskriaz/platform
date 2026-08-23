import {
  createSiteExtensionPackage,
  createSiteExtensionRegistry,
} from '@alumnicommons/ui/site-theme';

function FormsShortcode() {
  return null;
}

export const siteExtensionRegistry = createSiteExtensionRegistry([
  createSiteExtensionPackage('forms', (api) => {
    api.add_menu_page({
      key: 'forms.menu',
      destination: 'forms',
      area: 'site',
      pageTitle: 'Forms',
      menuTitle: 'Forms',
      slug: 'forms',
      href: '/admin/forms',
      icon: 'forms',
      position: 30,
    });
    api.add_shortcode({ tag: 'forms.registration', render: FormsShortcode });
  }),
]);
