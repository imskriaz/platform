import type { TenantContext } from '../tenancy/resolver.ts';
import type { ActiveLanguagesService } from './service.ts';
import type { LanguageMessageCatalog, LanguageRegistry } from './registry.ts';
import { DEFAULT_LANGUAGE_TEXT_DOMAIN } from '@platform/extensions';

export class LanguageCatalogNotFoundError extends Error {}
export class LanguageCatalogInputError extends Error {}

export class LanguageCatalogService {
  private readonly languages: Pick<ActiveLanguagesService, 'list'>;
  private readonly registry: Pick<LanguageRegistry, 'catalog'>;

  constructor(
    languages: Pick<ActiveLanguagesService, 'list'>,
    registry: Pick<LanguageRegistry, 'catalog'>,
  ) {
    this.languages = languages;
    this.registry = registry;
  }

  async get(tenant: TenantContext, locale: string, textDomain = DEFAULT_LANGUAGE_TEXT_DOMAIN): Promise<LanguageMessageCatalog> {
    if (!/^[a-z][a-z0-9-]{0,63}$/u.test(textDomain)) throw new LanguageCatalogInputError();
    if (!/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(locale)) throw new LanguageCatalogNotFoundError();
    const active = await this.languages.list(tenant);
    if (!active.some((language) => language.locale === locale)) throw new LanguageCatalogNotFoundError();
    const catalog = await this.registry.catalog(locale, textDomain);
    if (!catalog) throw new LanguageCatalogNotFoundError();
    if (catalog.locale !== locale || catalog.text_domain !== textDomain) throw new Error('The Language catalog identity is invalid.');
    return catalog;
  }
}
