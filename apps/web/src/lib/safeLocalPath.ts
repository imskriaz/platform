const LOCAL_ORIGIN = 'https://local.alumnicommons.invalid';
const MAX_LOCAL_PATH_LENGTH = 2_048;

export function safeLocalPath(value: string | null | undefined, fallback = '/'): string {
  const safeFallback = parseLocalPath(fallback) ?? '/';
  return parseLocalPath(value) ?? safeFallback;
}

function parseLocalPath(value: string | null | undefined): string | undefined {
  if (
    !value ||
    value.length > MAX_LOCAL_PATH_LENGTH ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('#') ||
    value.includes('\\') ||
    hasControlCharacters(value)
  ) {
    return undefined;
  }

  try {
    const url = new URL(value, LOCAL_ORIGIN);
    const decodedPath = decodeURIComponent(url.pathname);
    if (
      url.origin !== LOCAL_ORIGIN ||
      url.hash !== '' ||
      decodedPath.startsWith('//') ||
      decodedPath.includes('\\') ||
      hasControlCharacters(decodedPath)
    ) {
      return undefined;
    }
    return `${url.pathname}${url.search}`;
  } catch {
    return undefined;
  }
}

function hasControlCharacters(value: string): boolean {
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (codePoint !== undefined && (codePoint <= 31 || codePoint === 127)) {
      return true;
    }
  }
  return false;
}
