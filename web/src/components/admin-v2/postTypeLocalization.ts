import type { PostTypeDefinition } from '@platform/api-client';
import { useAdminLocale, useAdminTranslations } from './adminLocalization';
import { useOwnerCatalogs } from '@/extensions/owner-localization';

/** Code labels resolve only through their declared owner. Site labels are data. */
export function usePostTypeTranslations(definition: PostTypeDefinition | undefined) {
  const core = useAdminTranslations();
  const owners = useOwnerCatalogs(useAdminLocale(), definition?.text_domain ? [definition.text_domain] : []);
  return (value: string) => definition?.text_domain
    ? owners.get(definition.text_domain)?.(value) ?? value
    : definition?.owner === 'site' ? value : core(value);
}
