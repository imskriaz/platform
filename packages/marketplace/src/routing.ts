const reservedMarketplaceSlugs = new Set(['submission-access', 'submissions']);

export function publicMarketplaceDetailSlug(pathname: string): string | undefined {
  const match = /^\/api\/v1\/marketplace\/([a-z][a-z0-9-]*)$/u.exec(pathname);
  const slug = match?.[1];
  return slug && !reservedMarketplaceSlugs.has(slug) ? slug : undefined;
}
