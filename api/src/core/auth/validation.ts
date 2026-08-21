export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function validEmail(value: string): boolean {
  if (!value || Buffer.byteLength(value, 'utf8') > 254 || hasAsciiControl(value)) return false;
  const firstAt = value.indexOf('@');
  return firstAt > 0 && firstAt === value.lastIndexOf('@') && firstAt < value.length - 1;
}

export function normalizePhone(value: string): string {
  return value.replace(/[\s()-]/gu, '').trim();
}

export function validPhone(value: string): boolean {
  return /^\+[1-9][0-9]{1,14}$/u.test(value);
}

export function normalizeIdentity(identityType: 'email' | 'phone', value: string): string {
  return identityType === 'email' ? normalizeEmail(value) : normalizePhone(value);
}

export function validIdentity(identityType: 'email' | 'phone', value: string): boolean {
  return identityType === 'email' ? validEmail(value) : validPhone(value);
}

function hasAsciiControl(value: string): boolean {
  return [...value].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 0x20 || code === 0x7f;
  });
}
