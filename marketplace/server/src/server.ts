import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import {
  FilePluginArtifactStore,
  FileThemeArtifactStore,
  FileLanguageArtifactStore,
  createMarketplaceReleaseSigner,
  InvalidMarketplaceInputError,
  MarketplaceArtifactError,
  MarketplaceConflictError,
  MarketplaceForbiddenError,
  MarketplaceNotFoundError,
  PluginMarketplaceService,
  ThemeMarketplaceService,
  LanguageMarketplaceService,
  PostgreSQLPluginMarketplaceRepository,
  PostgreSQLThemeMarketplaceRepository,
  PostgreSQLLanguageMarketplaceRepository,
  PostgreSQLMarketplaceSubmitterEligibility,
  type MarketplaceActor,
  type PluginMarketplaceEntry,
} from './index.ts';
import { marketDatabasePool, withMarketTransaction } from './database.ts';
import {
  FileMarketplaceDownloadStore,
  MarketplaceDownloadGate,
  pipeMarketplaceDownload,
} from './download.ts';
import {
  renderLanguageDetails,
  renderLanguageDirectory,
  renderPluginDetails,
  renderPluginDirectory,
  renderThemeDetails,
  renderThemeDirectory,
} from './views.ts';
import { extractMarketplaceUpload, MarketplaceUploadGate, MAX_MARKETPLACE_UPLOAD_BYTES } from './upload.ts';
import { physicalStorageRoot } from '@platform/marketplace-client/storage';

const host = process.env.MARKETPLACE_HOST ?? '127.0.0.1';
const port = integer(process.env.MARKETPLACE_PORT ?? '3010', 1, 65_535, 'MARKETPLACE_PORT');
const marketplaceURL = configuredMarketplaceURL();
const platformURL = configuredPlatformURL();
const publisherStorageRoot = await physicalStorageRoot('MARKETPLACE_STORAGE_ROOT', process.env.MARKETPLACE_STORAGE_ROOT);
const artifacts = new FilePluginArtifactStore(publisherStorageRoot);
const releaseSigner = createMarketplaceReleaseSigner();
const downloads = new FileMarketplaceDownloadStore(publisherStorageRoot);
const eligibility = new PostgreSQLMarketplaceSubmitterEligibility(undefined, withMarketTransaction);
const authorizer = {
  can_submit: (actor: MarketplaceActor) => eligibility.eligible(actor),
  can_manage: async (actor: MarketplaceActor) => actor.platform_admin,
};
const pluginService = new PluginMarketplaceService(
  new PostgreSQLPluginMarketplaceRepository(withMarketTransaction),
  artifacts,
  authorizer,
  releaseSigner,
);
const themeService = new ThemeMarketplaceService(new PostgreSQLThemeMarketplaceRepository(withMarketTransaction), new FileThemeArtifactStore(publisherStorageRoot), authorizer, releaseSigner);
const languageService = new LanguageMarketplaceService(new PostgreSQLLanguageMarketplaceRepository(withMarketTransaction), new FileLanguageArtifactStore(publisherStorageRoot), authorizer, releaseSigner);
const uploadGate = new MarketplaceUploadGate(2);
const downloadGate = new MarketplaceDownloadGate();

const server = createServer(async (request, response) => {
  try {
    await route(request, response);
  } catch (error) {
    console.error('Marketplace request failed.', error);
    sendJSON(response, 503, { error: { code: 'marketplace_unavailable', message: 'The Marketplace is temporarily unavailable.' } });
  }
});
server.headersTimeout = 10_000;
server.requestTimeout = 120_000;
server.keepAliveTimeout = 5_000;
server.maxHeadersCount = 64;
server.maxRequestsPerSocket = 100;

server.listen(port, host, () => {
  console.log(`Platform Marketplace listening internally on http://${host}:${port}; public URL ${marketplaceURL.origin}.`);
});

async function route(request: IncomingMessage, response: ServerResponse): Promise<void> {
  if (request.headers.host !== marketplaceURL.host) return sendJSON(response, 400, { error: { code: 'invalid_host', message: 'The request host is invalid.' } });
  const url = new URL(request.url ?? '/', marketplaceURL);
  if (request.method === 'GET' && url.pathname === '/health') return sendJSON(response, 200, { status: 'ok', service: 'platform-marketplace' });
  if (request.method === 'GET' && url.pathname === '/marketplace/plugins') return publicPluginDirectory(response, url);
  if (request.method === 'GET' && url.pathname === '/marketplace/themes') return publicThemeDirectory(response, url);
  if (request.method === 'GET' && url.pathname === '/marketplace/languages') return publicLanguageDirectory(response, url);
  const publicPluginDetail = /^\/marketplace\/plugins\/([a-z][a-z0-9-]*)$/u.exec(url.pathname);
  if (request.method === 'GET' && publicPluginDetail) return publicPlugin(response, publicPluginDetail[1] ?? '');
  const publicThemeDetail = /^\/marketplace\/themes\/([a-z][a-z0-9-]*)$/u.exec(url.pathname);
  if (request.method === 'GET' && publicThemeDetail) return publicTheme(response, publicThemeDetail[1] ?? '');
  const publicLanguageDetail = /^\/marketplace\/languages\/([a-z][a-z0-9-]*)$/u.exec(url.pathname);
  if (request.method === 'GET' && publicLanguageDetail) return publicLanguage(response, publicLanguageDetail[1] ?? '');
  if (!url.pathname.startsWith('/api/v1/')) return sendHTML(response, 404, page('Not found', '<p>The requested page was not found.</p>'));
  await api(request, response, url);
}

async function api(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
  try {
    if (request.method === 'GET' && url.pathname === '/api/v1/marketplace/plugins') return sendJSON(response, 200, await pluginService.public_list(listQuery(url, false)));
    if (request.method === 'GET' && url.pathname === '/api/v1/marketplace/themes') return sendJSON(response, 200, await themeService.public_list(listQuery(url, false)));
    if (request.method === 'GET' && url.pathname === '/api/v1/marketplace/languages') return sendJSON(response, 200, await languageService.public_list(listQuery(url, false)));
    const pluginDependency = /^\/api\/v1\/marketplace\/plugins\/by-key\/([a-z][a-z0-9-]*)\/versions\/([0-9A-Za-z.-]+)$/u.exec(url.pathname);
    if (request.method === 'GET' && pluginDependency) return sendJSON(response, 200, await pluginService.publicDependency(pluginDependency[1] ?? '', pluginDependency[2] ?? ''));
    const themeDependency = /^\/api\/v1\/marketplace\/themes\/by-key\/([a-z][a-z0-9-]*)\/versions\/([0-9A-Za-z.-]+)$/u.exec(url.pathname);
    if (request.method === 'GET' && themeDependency) return sendJSON(response, 200, await themeService.publicDependency(themeDependency[1] ?? '', themeDependency[2] ?? ''));
    const languageDependency = /^\/api\/v1\/marketplace\/languages\/by-key\/([a-z][a-z0-9-]*)\/versions\/([0-9A-Za-z.-]+)$/u.exec(url.pathname);
    if (request.method === 'GET' && languageDependency) return sendJSON(response, 200, await languageService.publicDependency(languageDependency[1] ?? '', languageDependency[2] ?? ''));
    const pluginDetail = /^\/api\/v1\/marketplace\/plugins\/([a-z][a-z0-9-]*)$/u.exec(url.pathname);
    if (request.method === 'GET' && pluginDetail) return sendJSON(response, 200, await pluginService.public_get(pluginDetail[1] ?? ''));
    const themeDetail = /^\/api\/v1\/marketplace\/themes\/([a-z][a-z0-9-]*)$/u.exec(url.pathname);
    if (request.method === 'GET' && themeDetail) return sendJSON(response, 200, await themeService.public_get(themeDetail[1] ?? ''));
    const languageDetail = /^\/api\/v1\/marketplace\/languages\/([a-z][a-z0-9-]*)$/u.exec(url.pathname);
    if (request.method === 'GET' && languageDetail) return sendJSON(response, 200, await languageService.public_get(languageDetail[1] ?? ''));
    const pluginRelease = /^\/api\/v1\/marketplace\/plugins\/([a-z][a-z0-9-]*)\/releases\/([1-9][0-9]*)$/u.exec(url.pathname);
    if (request.method === 'GET' && pluginRelease) return sendJSON(response, 200, await pluginService.publicRelease(pluginRelease[1] ?? '', pluginRelease[2] ?? ''));
    const themeRelease = /^\/api\/v1\/marketplace\/themes\/([a-z][a-z0-9-]*)\/releases\/([1-9][0-9]*)$/u.exec(url.pathname);
    if (request.method === 'GET' && themeRelease) return sendJSON(response, 200, await themeService.publicRelease(themeRelease[1] ?? '', themeRelease[2] ?? ''));
    const languageRelease = /^\/api\/v1\/marketplace\/languages\/([a-z][a-z0-9-]*)\/releases\/([1-9][0-9]*)$/u.exec(url.pathname);
    if (request.method === 'GET' && languageRelease) return sendJSON(response, 200, await languageService.publicRelease(languageRelease[1] ?? '', languageRelease[2] ?? ''));
    const pluginReleaseDownload = /^\/api\/v1\/marketplace\/plugins\/([a-z][a-z0-9-]*)\/releases\/([1-9][0-9]*)\/download$/u.exec(url.pathname);
    if (request.method === 'GET' && pluginReleaseDownload) return publicArtifactDownload(response, () => pluginService.publicReleaseDownload(pluginReleaseDownload[1] ?? '', pluginReleaseDownload[2] ?? ''));
    const themeReleaseDownload = /^\/api\/v1\/marketplace\/themes\/([a-z][a-z0-9-]*)\/releases\/([1-9][0-9]*)\/download$/u.exec(url.pathname);
    if (request.method === 'GET' && themeReleaseDownload) return publicArtifactDownload(response, () => themeService.publicReleaseDownload(themeReleaseDownload[1] ?? '', themeReleaseDownload[2] ?? ''));
    const languageReleaseDownload = /^\/api\/v1\/marketplace\/languages\/([a-z][a-z0-9-]*)\/releases\/([1-9][0-9]*)\/download$/u.exec(url.pathname);
    if (request.method === 'GET' && languageReleaseDownload) return publicArtifactDownload(response, () => languageService.publicReleaseDownload(languageReleaseDownload[1] ?? '', languageReleaseDownload[2] ?? ''));
    const pluginDownload = /^\/api\/v1\/marketplace\/plugins\/([a-z][a-z0-9-]*)\/download$/u.exec(url.pathname);
    if (request.method === 'GET' && pluginDownload) return publicArtifactDownload(response, () => pluginService.publicDownload(pluginDownload[1] ?? ''));
    const themeDownload = /^\/api\/v1\/marketplace\/themes\/([a-z][a-z0-9-]*)\/download$/u.exec(url.pathname);
    if (request.method === 'GET' && themeDownload) return publicArtifactDownload(response, () => themeService.publicDownload(themeDownload[1] ?? ''));
    const languageDownload = /^\/api\/v1\/marketplace\/languages\/([a-z][a-z0-9-]*)\/download$/u.exec(url.pathname);
    if (request.method === 'GET' && languageDownload) return publicArtifactDownload(response, () => languageService.publicDownload(languageDownload[1] ?? ''));
    const tenant = await marketTenant();
    const actor = await authenticatedActor(request, tenant);
    assertMutationOrigin(request);
    if (request.method === 'GET' && url.pathname === '/api/v1/marketplace/plugins/submission-access') return sendJSON(response, 200, await pluginService.submissionAccess(actor));
    if (request.method === 'GET' && url.pathname === '/api/v1/marketplace/themes/submission-access') return sendJSON(response, 200, await themeService.submissionAccess(actor));
    if (request.method === 'GET' && url.pathname === '/api/v1/marketplace/languages/submission-access') return sendJSON(response, 200, await languageService.submissionAccess(actor));
    if (url.pathname === '/api/v1/marketplace/plugins/submissions') {
      if (request.method === 'GET') return sendJSON(response, 200, await pluginService.submissions(actor, listQuery(url, true)));
      if (request.method === 'POST') return sendJSON(response, 201, await pluginService.create(actor, await jsonBody(request)));
    }
    if (url.pathname === '/api/v1/marketplace/themes/submissions') {
      if (request.method === 'GET') return sendJSON(response, 200, await themeService.submissions(actor, listQuery(url, true)));
      if (request.method === 'POST') return sendJSON(response, 201, await themeService.create(actor, await jsonBody(request)));
    }
    if (url.pathname === '/api/v1/marketplace/languages/submissions') {
      if (request.method === 'GET') return sendJSON(response, 200, await languageService.submissions(actor, listQuery(url, true)));
      if (request.method === 'POST') return sendJSON(response, 201, await languageService.create(actor, await jsonBody(request)));
    }
    const pluginSubmissionRelease = /^\/api\/v1\/marketplace\/plugins\/submissions\/([a-z][a-z0-9-]*)\/releases$/u.exec(url.pathname);
    if (request.method === 'POST' && pluginSubmissionRelease) {
      const releaseSlot = uploadGate.acquire();
      if (!releaseSlot) return sendJSON(response, 429, { error: { code: 'marketplace_busy', message: 'Marketplace uploads are busy. Try again shortly.' } });
      try {
        const uploadBody = await fixedLengthBody(request, MAX_MARKETPLACE_UPLOAD_BYTES);
        const file = extractMarketplaceUpload(request.headers['content-type'], uploadBody);
        return sendJSON(response, 201, await pluginService.submitRelease(actor, pluginSubmissionRelease[1] ?? '', file));
      } finally {
        releaseSlot();
      }
    }
    const themeSubmissionRelease = /^\/api\/v1\/marketplace\/themes\/submissions\/([a-z][a-z0-9-]*)\/releases$/u.exec(url.pathname);
    if (request.method === 'POST' && themeSubmissionRelease) return submitMarketplaceRelease(request, response, (file) => themeService.submitRelease(actor, themeSubmissionRelease[1] ?? '', file));
    const languageSubmissionRelease = /^\/api\/v1\/marketplace\/languages\/submissions\/([a-z][a-z0-9-]*)\/releases$/u.exec(url.pathname);
    if (request.method === 'POST' && languageSubmissionRelease) return submitMarketplaceRelease(request, response, (file) => languageService.submitRelease(actor, languageSubmissionRelease[1] ?? '', file));
    if (request.method === 'GET' && url.pathname === '/api/v1/admin/platform/marketplace/plugins') return sendJSON(response, 200, await pluginService.admin_list(actor, listQuery(url, true)));
    if (request.method === 'GET' && url.pathname === '/api/v1/admin/platform/marketplace/themes') return sendJSON(response, 200, await themeService.admin_list(actor, listQuery(url, true)));
    if (request.method === 'GET' && url.pathname === '/api/v1/admin/platform/marketplace/languages') return sendJSON(response, 200, await languageService.admin_list(actor, listQuery(url, true)));
    const pluginReview = /^\/api\/v1\/admin\/platform\/marketplace\/plugins\/releases\/([1-9][0-9]*)\/review$/u.exec(url.pathname);
    if (request.method === 'PUT' && pluginReview) return sendJSON(response, 200, await pluginService.review(actor, pluginReview[1] ?? '', await jsonBody(request)));
    const themeReview = /^\/api\/v1\/admin\/platform\/marketplace\/themes\/releases\/([1-9][0-9]*)\/review$/u.exec(url.pathname);
    if (request.method === 'PUT' && themeReview) return sendJSON(response, 200, await themeService.review(actor, themeReview[1] ?? '', await jsonBody(request)));
    const languageReview = /^\/api\/v1\/admin\/platform\/marketplace\/languages\/releases\/([1-9][0-9]*)\/review$/u.exec(url.pathname);
    if (request.method === 'PUT' && languageReview) return sendJSON(response, 200, await languageService.review(actor, languageReview[1] ?? '', await jsonBody(request)));
    sendJSON(response, 404, { error: { code: 'not_found', message: 'The requested Marketplace resource was not found.' } });
  } catch (error) {
    if (response.headersSent) {
      response.destroy(error instanceof Error ? error : undefined);
      return;
    }
    if (error instanceof AuthenticationError) return sendJSON(response, 401, { error: { code: 'authentication_required', message: 'Sign in to continue.' } });
    if (error instanceof InvalidMarketplaceInputError || error instanceof SyntaxError) return sendJSON(response, 400, { error: { code: 'invalid_marketplace_request', message: 'Check the Marketplace details and try again.' } });
    if (error instanceof MarketplaceForbiddenError) return sendJSON(response, 403, { error: { code: 'capability_required', message: 'You do not have access to this Marketplace action.' } });
    if (error instanceof MarketplaceNotFoundError) return sendJSON(response, 404, { error: { code: 'not_found', message: 'The requested Marketplace item was not found.' } });
    if (error instanceof MarketplaceConflictError) return sendJSON(response, 409, { error: { code: 'marketplace_conflict', message: 'This Marketplace item changed. Refresh and try again.' } });
    if (error instanceof MarketplaceArtifactError) return sendJSON(response, 503, { error: { code: 'marketplace_storage_unavailable', message: 'Marketplace storage is temporarily unavailable.' } });
    throw error;
  }
}

async function publicArtifactDownload(
  response: ServerResponse,
  resolve: () => Promise<{ filename: string; object_key: string }>,
): Promise<void> {
  const releaseSlot = downloadGate.acquire();
  if (!releaseSlot) {
    sendJSON(response, 429, {
      error: {
        code: 'marketplace_busy',
        message: 'Marketplace downloads are busy. Try again shortly.',
      },
    });
    return;
  }
  try {
    const file = await resolve();
    const download = await downloads.open(file.object_key);
    response.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Length': String(download.size),
      'Content-Disposition': `attachment; filename="${file.filename}"`,
      'X-Content-Type-Options': 'nosniff',
    });
    await pipeMarketplaceDownload(download, response);
  } finally {
    releaseSlot();
  }
}

async function submitMarketplaceRelease(
  request: IncomingMessage,
  response: ServerResponse,
  submit: (file: Buffer) => Promise<unknown>,
): Promise<void> {
  const releaseSlot = uploadGate.acquire();
  if (!releaseSlot) {
    sendJSON(response, 429, {
      error: {
        code: 'marketplace_busy',
        message: 'Marketplace uploads are busy. Try again shortly.',
      },
    });
    return;
  }
  try {
    const uploadBody = await fixedLengthBody(request, MAX_MARKETPLACE_UPLOAD_BYTES);
    const file = extractMarketplaceUpload(request.headers['content-type'], uploadBody);
    sendJSON(response, 201, await submit(file));
  } finally {
    releaseSlot();
  }
}

async function publicPluginDirectory(response: ServerResponse, url: URL): Promise<void> {
  sendHTML(response, 200, renderPluginDirectory(await pluginService.public_list(listQuery(url, false)), url));
}
async function publicThemeDirectory(response: ServerResponse, url: URL): Promise<void> {
  sendHTML(response, 200, renderThemeDirectory(await themeService.public_list(listQuery(url, false)), url));
}
async function publicLanguageDirectory(response: ServerResponse, url: URL): Promise<void> {
  sendHTML(response, 200, renderLanguageDirectory(await languageService.public_list(listQuery(url, false)), url));
}

async function publicPlugin(response: ServerResponse, slug: string): Promise<void> {
  try {
    const item = await pluginService.public_get(slug);
    sendHTML(response, 200, renderPluginDetails(item));
  } catch (error) {
    if (error instanceof MarketplaceNotFoundError) return sendHTML(response, 404, page('Plugin unavailable', '<p>This Plugin is not currently published.</p>'));
    throw error;
  }
}

async function publicTheme(response: ServerResponse, slug: string): Promise<void> {
  try {
    const item = await themeService.public_get(slug);
    sendHTML(response, 200, renderThemeDetails(item));
  } catch (error) {
    if (error instanceof MarketplaceNotFoundError) return sendHTML(response, 404, page('Theme unavailable', '<p>This Theme is not currently published.</p>'));
    throw error;
  }
}

async function publicLanguage(response: ServerResponse, slug: string): Promise<void> {
  try {
    const item = await languageService.public_get(slug);
    sendHTML(response, 200, renderLanguageDetails(item));
  } catch (error) {
    if (error instanceof MarketplaceNotFoundError) return sendHTML(response, 404, page('Language unavailable', '<p>This Language is not currently published.</p>'));
    throw error;
  }
}

type MarketTenant = { network_id: string; site_id: string };
let tenantCache: Promise<MarketTenant> | undefined;
function marketTenant(): Promise<MarketTenant> {
  tenantCache ??= marketDatabasePool().query<MarketTenant>(`
    SELECT network_id, site_id
    FROM active_site_resolution
    WHERE url = $1 AND path_prefix = '/' AND is_primary
    LIMIT 1
  `, [platformURL]).then((result) => {
    const tenant = result.rows[0];
    if (!tenant) throw new Error('PLATFORM_URL must identify the active root Platform Site.');
    return tenant;
  });
  return tenantCache;
}

async function authenticatedActor(request: IncomingMessage, tenant: MarketTenant): Promise<MarketplaceActor> {
  const token = cookie(request.headers.cookie, 'platform_session');
  if (!token) throw new AuthenticationError();
  const hash = createHash('sha256').update(token).digest('hex');
  const result = await withMarketTransaction({
    ...tenantContext(tenant),
    authentication: true,
    sessionTokenHash: hash,
  }, (client) => client.query<{ id: string; platform_admin: boolean; network_admin: boolean }>(`
    SELECT account.id::TEXT, account.is_platform_admin AS platform_admin,
           COALESCE(membership.network_role = 'network_admin', FALSE) AS network_admin
    FROM user_session AS session
    JOIN users AS account ON account.id = session.user_id
    LEFT JOIN LATERAL (
      SELECT effective.*
      FROM effective_network_membership($2::BIGINT, account.id) AS effective
      WHERE effective.membership_status = 'active'
      LIMIT 1
    ) AS membership ON TRUE
    WHERE session.token_hash = $1 AND session.revoked_at IS NULL AND session.expires_at > NOW()
      AND account.status = 'active' AND (account.is_platform_admin OR membership.membership_id IS NOT NULL)
    LIMIT 1
  `, [hash, tenant.network_id]));
  const principal = result.rows[0];
  if (!principal) throw new AuthenticationError();
  return { user_id: principal.id, network_id: tenant.network_id, site_id: tenant.site_id, platform_admin: principal.platform_admin, network_admin: principal.network_admin };
}

function tenantContext(tenant: MarketTenant) { return { networkId: tenant.network_id, siteId: tenant.site_id }; }
function listQuery(url: URL, allowStatus: boolean) { return { search: url.searchParams.get('search') ?? '', ...(allowStatus ? { status: url.searchParams.get('status') ?? undefined } : {}), limit: Number(url.searchParams.get('limit') ?? 20), offset: Number(url.searchParams.get('offset') ?? 0) }; }
async function jsonBody(request: IncomingMessage): Promise<unknown> { if (!/^application\/json(?:\s*;|$)/iu.test(request.headers['content-type'] ?? '')) throw new InvalidMarketplaceInputError(); const content = await body(request, 1_000_000); return JSON.parse(content.toString('utf8')); }
async function body(request: IncomingMessage, maximum: number): Promise<Buffer> { const chunks: Buffer[] = []; let size = 0; for await (const chunk of request) { const value = Buffer.from(chunk); size += value.length; if (size > maximum) throw new InvalidMarketplaceInputError(); chunks.push(value); } return Buffer.concat(chunks); }
async function fixedLengthBody(request: IncomingMessage, maximum: number): Promise<Buffer> {
  const rawLength = request.headers['content-length'];
  if (typeof rawLength !== 'string' || !/^[1-9][0-9]*$/u.test(rawLength)) throw new InvalidMarketplaceInputError();
  const length = Number(rawLength);
  if (!Number.isSafeInteger(length) || length > maximum) throw new InvalidMarketplaceInputError();
  const result = Buffer.allocUnsafe(length);
  let offset = 0;
  for await (const chunk of request) {
    const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    if (offset + value.byteLength > length) throw new InvalidMarketplaceInputError();
    value.copy(result, offset);
    offset += value.byteLength;
  }
  if (offset !== length) throw new InvalidMarketplaceInputError();
  return result;
}
function cookie(header: string | undefined, name: string): string | undefined { return header?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1); }
function assertMutationOrigin(request: IncomingMessage): void {
  if (request.method !== 'POST' && request.method !== 'PUT' && request.method !== 'DELETE') return;
  const origin = request.headers.origin;
  if ((origin && origin !== marketplaceURL.origin) || request.headers['sec-fetch-site'] === 'cross-site') throw new MarketplaceForbiddenError();
}
function configuredMarketplaceURL(): URL { const raw = process.env.MARKETPLACE_URL; if (!raw) throw new Error('MARKETPLACE_URL is required.'); const url = new URL(raw); if (url.protocol !== 'https:' || url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash || url.origin !== raw) throw new Error('MARKETPLACE_URL must be a canonical HTTPS origin without a public port.'); return url; }
function configuredPlatformURL(): string { const raw = process.env.PLATFORM_URL; if (!raw) throw new Error('PLATFORM_URL is required.'); const url = new URL(raw); if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash || url.origin !== raw) throw new Error('PLATFORM_URL must be a canonical root Site URL.'); return raw; }
function integer(raw: string, min: number, max: number, name: string): number { const value = Number(raw); if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`${name} is invalid.`); return value; }
function sendJSON(response: ServerResponse, status: number, value: unknown): void { response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); response.end(JSON.stringify(value)); }
function sendHTML(response: ServerResponse, status: number, value: string): void { response.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'", 'X-Content-Type-Options': 'nosniff' }); response.end(value); }
function escapeHTML(value: string): string { return value.replace(/[&<>"']/gu, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!); }
function page(title: string, content: string): string { return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHTML(title)} · Platform</title><style>body{margin:0;background:#f7f8fa;color:#17202a;font:16px/1.6 system-ui}main{max-width:760px;margin:64px auto;padding:32px 24px;background:#fff;border:1px solid #d9dee5;border-radius:16px}a{color:#087f78}</style><main>${content}</main></html>`; }
class AuthenticationError extends Error {}
