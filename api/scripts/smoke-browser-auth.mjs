import process from 'node:process';
import { request as httpRequest } from 'node:http';

const listener = process.env.SMOKE_LISTENER_URL ?? 'http://127.0.0.1:3000';
const sourceAuthority = process.env.SMOKE_SOURCE_AUTHORITY ?? 'my.ateb.localhost:3000';
const targetAuthority = process.env.SMOKE_TARGET_AUTHORITY ?? 'alumnicommons.localhost:3000';
const email = process.env.SMOKE_AUTH_EMAIL ?? 'skriaz@live.com';
const listenerURL = new URL(listener);
if (listenerURL.protocol !== 'http:') throw new Error('SMOKE_LISTENER_URL must use http://.');

const sourceOrigin = `http://${sourceAuthority}`;
const targetOrigin = `http://${targetAuthority}`;

const otp = await jsonRequest(sourceAuthority, '/api/v1/auth/otp/request', {
  body: { identity_type: 'email', identity: email },
});
if (!otp.body.dev_code) throw new Error('Development OTP response omitted dev_code.');

const verified = await jsonRequest(sourceAuthority, '/api/v1/auth/otp/verify', {
  body: { identity_type: 'email', identity: email, code: otp.body.dev_code, client_type: 'web' },
});
if (!verified.body.authenticated) throw new Error('Source Site sign-in failed.');
const sourceSession = responseCookie(verified.response, 'alumnicommons_session');

const started = await jsonRequest(targetAuthority, '/api/v1/auth/browser/start', {
  body: { source_url: sourceOrigin, return_path: '/admin' },
  origin: targetOrigin,
});
if (started.body.authenticated || !started.body.authorization_url) {
  throw new Error('Target Site did not start a browser authorization flow.');
}
const flowCookie = responseCookie(started.response, 'alumnicommons_auth_flow');
const authorizationURL = new URL(started.body.authorization_url);

const authorized = await jsonRequest(sourceAuthority, '/api/v1/auth/browser/authorize', {
  body: {
    target_url: requiredQuery(authorizationURL, 'target_url'),
    state: requiredQuery(authorizationURL, 'state'),
    code_challenge: requiredQuery(authorizationURL, 'code_challenge'),
  },
  cookie: sourceSession,
  origin: sourceOrigin,
});
const callbackURL = new URL(authorized.body.redirect_url);
const exchangeBody = {
  code: requiredQuery(callbackURL, 'code'),
  state: requiredQuery(callbackURL, 'state'),
};

const exchanged = await jsonRequest(targetAuthority, '/api/v1/auth/browser/exchange', {
  body: exchangeBody,
  cookie: flowCookie,
  origin: targetOrigin,
});
if (exchanged.body.return_path !== '/admin') throw new Error('Browser return path changed during handoff.');
const targetSession = responseCookie(exchanged.response, 'alumnicommons_session');

const session = await jsonRequest(targetAuthority, '/api/v1/auth/session', {
  cookie: targetSession,
  method: 'GET',
});
if (!session.body.authenticated || session.body.user?.email !== email) {
  throw new Error('Target Site session was not created for the authorized user.');
}

await jsonRequest(targetAuthority, '/api/v1/auth/browser/exchange', {
  body: exchangeBody,
  cookie: flowCookie,
  expectedStatus: 400,
  origin: targetOrigin,
});

console.log(`Browser auth smoke passed: ${sourceOrigin} -> ${targetOrigin} (${email}).`);

async function jsonRequest(authority, path, options = {}) {
  const method = options.method ?? 'POST';
  const requestBody = options.body ? JSON.stringify(options.body) : '';
  const headers = { Host: authority };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = Buffer.byteLength(requestBody);
  }
  if (options.cookie) headers.Cookie = options.cookie;
  if (options.origin) headers.Origin = options.origin;
  const response = await sendRequest({
    method,
    headers,
    path,
    body: requestBody,
  });
  const body = JSON.parse(response.body);
  const expectedStatus = options.expectedStatus ?? 200;
  if (response.statusCode !== expectedStatus) {
    throw new Error(`${method} ${authority}${path} returned ${response.statusCode}: ${JSON.stringify(body)}`);
  }
  return { body, response };
}

function responseCookie(response, name) {
  for (const value of response.setCookies) {
    if (value.startsWith(`${name}=`)) return value.split(';', 1)[0];
  }
  throw new Error(`Response omitted ${name} cookie.`);
}

function requiredQuery(url, name) {
  const value = url.searchParams.get(name);
  if (!value) throw new Error(`Authorization URL omitted ${name}.`);
  return value;
}

function sendRequest({ method, headers, path, body }) {
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      hostname: listenerURL.hostname,
      port: listenerURL.port,
      method,
      path,
      headers,
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve({
        statusCode: response.statusCode,
        setCookies: response.headers['set-cookie'] ?? [],
        body: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    request.on('error', reject);
    request.setTimeout(30_000, () => request.destroy(new Error('Smoke request timed out.')));
    request.end(body);
  });
}
