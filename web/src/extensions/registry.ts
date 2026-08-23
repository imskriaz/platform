import {
  createSiteExtensionPackage,
  createSiteExtensionRegistry,
} from '@alumnicommons/ui/site-theme';

function FormsShortcode() {
  return null;
}

export const siteExtensionRegistry = createSiteExtensionRegistry([
  createSiteExtensionPackage('forms', (api) => {
    api.add_menu_page('Forms', 'Forms', 'forms.definitions', 'forms', undefined, 'forms', 30);
    api.add_shortcode({ tag: 'forms.registration', render: FormsShortcode });
  }),
]);
