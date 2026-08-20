export const SESSION_COOKIE = 'alumnicommons_session';

export function sessionCredential(request: Request): string {
  const authorization = request.headers.get('authorization')?.trim() ?? '';
  if (/^Bearer\s+/iu.test(authorization)) return authorization.slice(7).trim();
  return requestCookie(request, SESSION_COOKIE);
}

export function requestCookie(request: Request, name: string): string {
  const cookieHeader = request.headers.get('cookie') ?? '';
  for (const cookie of cookieHeader.split(';')) {
    const separator = cookie.indexOf('=');
    if (separator < 0) continue;
    if (cookie.slice(0, separator).trim() === name) return cookie.slice(separator + 1).trim();
  }
  return '';
}
