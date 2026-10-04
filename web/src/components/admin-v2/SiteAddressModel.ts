import type { SiteConfigurationInput } from '@platform/api-client';

export type SiteAddresses = Pick<SiteConfigurationInput, 'url' | 'url_aliases' | 'url_redirects'>;
export type AddressType = 'primary' | 'alias' | 'redirect';
export type SiteAddress = { url: string; type: AddressType };

export function siteAddresses(value: SiteAddresses): SiteAddress[] {
  return [{ url: value.url, type: 'primary' }, ...value.url_aliases.map((url) => ({ url, type: 'alias' as const })), ...value.url_redirects.map((url) => ({ url, type: 'redirect' as const }))];
}

export function usedSiteAddress(value: SiteAddresses, location: string): string | undefined {
  try {
    const current = new URL(location);
    return siteAddresses(value).filter(({ url }) => {
      try {
        const address = new URL(url);
        const prefix = address.pathname.replace(/\/+$/, '');
        return address.origin === current.origin && (!prefix || current.pathname === prefix || current.pathname.startsWith(`${prefix}/`));
      } catch { return false; }
    }).sort((left, right) => new URL(right.url).pathname.length - new URL(left.url).pathname.length)[0]?.url;
  } catch { return undefined; }
}

export function changeSiteAddress(value: SiteAddresses, index: number, change: Partial<SiteAddress> | null, protectedURL?: string, primaryEditable = true): SiteAddresses {
  const rows = siteAddresses(value);
  const row = rows[index];
  if (!row || row.url === protectedURL || (row.type === 'primary' && !primaryEditable)) return value;
  if (change === null) {
    if (row.type === 'primary') return value;
    rows.splice(index, 1);
  } else {
    if (change.type && change.type !== row.type) {
      // Promoting a row also demotes the previous primary; neither may be protected.
      if (change.type === 'primary') {
        if (!primaryEditable || rows[0].url === protectedURL || !row.url.trim()) return value;
        rows[0].type = 'alias';
      } else if (row.type === 'primary') return value;
    }
    rows[index] = { ...row, ...change };
  }
  return {
    url: rows.find((entry) => entry.type === 'primary')!.url,
    url_aliases: rows.filter((entry) => entry.type === 'alias').map((entry) => entry.url),
    url_redirects: rows.filter((entry) => entry.type === 'redirect').map((entry) => entry.url),
  };
}
