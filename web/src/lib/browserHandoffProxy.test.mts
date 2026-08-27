import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const proxyURL = new URL('../proxy.ts', import.meta.url);
const loginURL = new URL('../app/login/page.tsx', import.meta.url);
const loginExperienceURL = new URL('../components/auth/LoginExperience.tsx', import.meta.url);

test('completes successful browser handoffs as server redirects before rendering login', async () => {
  const source = await readFile(proxyURL, 'utf8');

  assert.match(source, /applicationPath === '\/login'/);
  assert.match(source, /continueBrowserHandoff\(request, site, scheme\)/);
  assert.match(source, /\/api\/v1\/auth\/browser\/start/);
  assert.match(source, /\/api\/v1\/auth\/browser\/authorize/);
  assert.match(source, /\/api\/v1\/auth\/browser\/exchange/);
  assert.match(source, /NextResponse\.redirect\(destination, 303\)/);
  assert.match(source, /response\.headers\.append\('Set-Cookie', cookie\)/);
  assert.match(source, /timeoutMs = 5_000/u);
  assert.match(source, /AbortSignal\.timeout\(timeoutMs\)/u);
});

test('renders direct sign-in immediately while keeping automatic handoffs quiet', async () => {
  const [source, experience] = await Promise.all([
    readFile(loginURL, 'utf8'),
    readFile(loginExperienceURL, 'utf8'),
  ]);

  assert.match(source, /enabled: flow\.current\.kind === 'direct'/);
  assert.match(source, /useState\(flow\.current\.kind === 'direct'\)/);
  assert.ok(source.indexOf('if (showOtp)') < source.indexOf('if (!flowError)'));
  assert.match(source, /if \(current\.kind === 'authorize'\)[\s\S]*authorize\.mutate/);
  assert.match(source, /if \(!flowError\)[\s\S]*LoginLoadingState/);
  assert.match(experience, /Opening your destination/);
  assert.doesNotMatch(source, /Preparing sign-in|Opening sign-in|Continuing to your Site|Completing sign-in/);
  assert.doesNotMatch(source, /Loader2/);
  assert.doesNotMatch(source, /window\.location\.assign/);
});

test('routes unauthenticated private Site pages to the Site login without exposing admin paths', async () => {
  const source = await readFile(proxyURL, 'utf8');

  assert.match(source, /!adminRequest && applicationPath !== '\/login' && site\.status === 'private'/);
  assert.match(source, /resolveAuthSession\(host, originalPath, scheme, request\.headers\.get\('cookie'\)\)/);
  assert.match(source, /privateSiteLoginResponse\(request, siteBasePath, applicationPath\)/);
  assert.match(source, /destination\.searchParams\.set\('next', `\$\{applicationPath\}\$\{request\.nextUrl\.search\}`\)/);
  assert.match(source, /NextResponse\.redirect\(destination, 303\)/);
  assert.match(source, /'Cache-Control', 'private, no-store'/);
});

test('resolves Site and session state through the bounded monolith HTTP boundary', async () => {
  const source = await readFile(proxyURL, 'utf8');

  assert.doesNotMatch(source, /from '@platform\/api'|routeApiRequest/u);
  assert.doesNotMatch(source, /process\.env\.API_INTERNAL_URL|process\.env\.API_UPSTREAM/u);
  assert.match(source, /const monolithInternalUrl = `http:\/\/127\.0\.0\.1:\$\{process\.env\.PORT \|\| process\.env\.WEB_PORT \|\| '3000'\}`/u);
  assert.match(source, /requestInternalJSON\(endpoint, headers, isValue, undefined, 5_000\)/u);
  assert.match(source, /size > 16 \* 1024/u);
  assert.match(source, /AbortSignal\.timeout\(timeoutMs\)/u);
});
