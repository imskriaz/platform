import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { MAX_SITE_URL_LENGTH } from '../tenancy/routing.ts';
import { parseAbsoluteSiteURL, type SiteURL } from '../tenancy/site-url.ts';
import { InvalidBrowserFlowError } from './errors.ts';
import { validOpaqueValue } from './crypto.ts';

export const BROWSER_FLOW_COOKIE = 'alumnicommons_auth_flow';
export const BROWSER_FLOW_TTL_MS = 5 * 60_000;
export const BROWSER_HANDOFF_TTL_MS = 60_000;

export type BrowserFlow = {
  version: 1;
  expiresAt: number;
  state: string;
  verifier: string;
  returnPath: string;
  sourceURL: string;
  targetURL: string;
  targetOrigin: string;
  networkId: string;
  siteId: string;
};

type StoredBrowserFlow = {
  v: number;
  exp: number;
  state: string;
  verifier: string;
  return_path: string;
  source_url: string;
  target_url: string;
  target_origin: string;
  network_id: string;
  site_id: string;
};

export function exactSiteURL(raw: string): SiteURL {
  if (!raw || raw.length > MAX_SITE_URL_LENGTH) throw new InvalidBrowserFlowError();
  let parsed: SiteURL;
  try {
    parsed = parseAbsoluteSiteURL(raw);
  } catch {
    throw new InvalidBrowserFlowError();
  }
  if (parsed.url !== raw) throw new InvalidBrowserFlowError();
  return parsed;
}

export function exactOrigin(raw: string): string {
  const parsed = exactSiteURL(raw);
  if (parsed.url !== parsed.origin || parsed.pathPrefix !== '/') throw new InvalidBrowserFlowError();
  return parsed.origin;
}

export function safeReturnPath(raw: string): string {
  const value = raw.trim() || '/';
  if (
    value.length > 2_048
    || !value.startsWith('/')
    || value.startsWith('//')
    || value.includes('\\')
    || value.includes('#')
    || hasASCIIControl(value)
  ) throw new InvalidBrowserFlowError();

  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
    const parsed = new URL(value, 'https://return.invalid');
    if (parsed.origin !== 'https://return.invalid') throw new InvalidBrowserFlowError();
  } catch {
    throw new InvalidBrowserFlowError();
  }
  if (decoded.startsWith('//') || decoded.includes('\\') || hasASCIIControl(decoded)) {
    throw new InvalidBrowserFlowError();
  }
  const decodedPath = decoded.split('?', 1)[0] ?? '';
  if (decodedPath.split('/').some((segment) => segment === '.' || segment === '..')) {
    throw new InvalidBrowserFlowError();
  }
  return value;
}

export function sitePath(pathPrefix: string, suffix: string): string {
  return pathPrefix === '/' ? suffix : `${pathPrefix}${suffix}`;
}

export function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function signBrowserFlow(flow: BrowserFlow, key: Uint8Array): string {
  const stored: StoredBrowserFlow = {
    v: flow.version,
    exp: flow.expiresAt,
    state: flow.state,
    verifier: flow.verifier,
    return_path: flow.returnPath,
    source_url: flow.sourceURL,
    target_url: flow.targetURL,
    target_origin: flow.targetOrigin,
    network_id: flow.networkId,
    site_id: flow.siteId,
  };
  const payload = Buffer.from(JSON.stringify(stored)).toString('base64url');
  return `${payload}.${flowSignature(payload, key)}`;
}

export function verifyBrowserFlow(value: string, key: Uint8Array, now = Date.now()): BrowserFlow {
  if (value.length > 8_192) throw new InvalidBrowserFlowError();
  const parts = value.split('.');
  if (parts.length !== 2 || !constantTimeEqual(flowSignature(parts[0] ?? '', key), parts[1] ?? '')) {
    throw new InvalidBrowserFlowError();
  }

  let stored: unknown;
  try {
    stored = JSON.parse(Buffer.from(parts[0] ?? '', 'base64url').toString('utf8'));
  } catch {
    throw new InvalidBrowserFlowError();
  }
  if (!validStoredFlow(stored) || stored.v !== 1 || stored.exp <= Math.floor(now / 1_000)) {
    throw new InvalidBrowserFlowError();
  }
  if (!validOpaqueValue(stored.state) || !validOpaqueValue(stored.verifier)) {
    throw new InvalidBrowserFlowError();
  }

  const returnPath = safeReturnPath(stored.return_path);
  const target = exactSiteURL(stored.target_url);
  const source = exactSiteURL(stored.source_url);
  if (
    target.origin !== stored.target_origin
    || !stored.network_id
    || !stored.site_id
    || source.url !== stored.source_url
  ) throw new InvalidBrowserFlowError();

  return {
    version: 1,
    expiresAt: stored.exp,
    state: stored.state,
    verifier: stored.verifier,
    returnPath,
    sourceURL: source.url,
    targetURL: target.url,
    targetOrigin: target.origin,
    networkId: stored.network_id,
    siteId: stored.site_id,
  };
}

export function parseHandoffCode(value: string): { id: string; secret: string } {
  const match = /^([1-9][0-9]*)\.([A-Za-z0-9_-]{43})$/u.exec(value.trim());
  if (!match || !validOpaqueValue(match[2] ?? '')) throw new InvalidBrowserFlowError();
  return { id: match[1] ?? '', secret: match[2] ?? '' };
}

export function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  return timingSafeEqual(Buffer.from(left), Buffer.from(right));
}

function flowSignature(payload: string, key: Uint8Array): string {
  return createHmac('sha256', key).update('browser-flow\0').update(payload).digest('base64url');
}

function validStoredFlow(value: unknown): value is StoredBrowserFlow {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const keys = [
    'v', 'exp', 'state', 'verifier', 'return_path', 'source_url',
    'target_url', 'target_origin', 'network_id', 'site_id',
  ];
  if (Object.keys(record).length !== keys.length || keys.some((key) => !Object.hasOwn(record, key))) {
    return false;
  }
  return Number.isSafeInteger(record.v)
    && Number.isSafeInteger(record.exp)
    && keys.slice(2).every((key) => typeof record[key] === 'string');
}

function hasASCIIControl(value: string): boolean {
  return [...value].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 0x20 || code === 0x7f;
  });
}
