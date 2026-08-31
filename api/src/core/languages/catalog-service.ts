import type { TenantContext } from '../tenancy/resolver.ts';
import type { ActiveLanguagesService } from './service.ts';
import type { LanguageMessageCatalog, LanguageRegistry } from './registry.ts';

export class LanguageCatalogNotFoundError extends Error {}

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

  async get(tenant: TenantContext, locale: string): Promise<LanguageMessageCatalog> {
    if (!/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(locale)) throw new LanguageCatalogNotFoundError();
    const active = await this.languages.list(tenant);
    if (!active.some((language) => language.locale === locale)) throw new LanguageCatalogNotFoundError();
    const catalog = await this.registry.catalog(locale);
    if (!catalog) throw new LanguageCatalogNotFoundError();
    return catalog;
  }
}
