export type RequestScheme = 'http' | 'https';

export function resolveTrustedRequestScheme(
  forwardedScheme: string | null,
  requestProtocol: string,
): RequestScheme {
  if (forwardedScheme !== null) {
    if (forwardedScheme === 'http' || forwardedScheme === 'https') {
      return forwardedScheme;
    }
    throw new Error('The forwarded request scheme is invalid.');
  }

  if (requestProtocol === 'http:' || requestProtocol === 'https:') {
    return requestProtocol.slice(0, -1) as RequestScheme;
  }
  throw new Error('The request scheme is invalid.');
}
