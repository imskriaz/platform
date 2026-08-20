export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function validEmail(value: string): boolean {
  if (!value || Buffer.byteLength(value, 'utf8') > 254 || hasAsciiControl(value)) return false;
  const firstAt = value.indexOf('@');
  return firstAt > 0 && firstAt === value.lastIndexOf('@') && firstAt < value.length - 1;
}

function hasAsciiControl(value: string): boolean {
  return [...value].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 0x20 || code === 0x7f;
  });
}
