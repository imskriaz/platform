import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
  scrypt,
} from 'node:crypto';

const OPAQUE_VALUE_LENGTH = 43;
const PASSWORD_KEY_LENGTH = 32;
const PASSWORD_SCRYPT_N = 16_384;
const PASSWORD_SCRYPT_R = 8;
const PASSWORD_SCRYPT_P = 1;

export function generateOtp(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function hashOtp(value: string, pepper: Uint8Array): string {
  return createHmac('sha256', pepper).update(value).digest('hex');
}

export function hashesMatch(actual: string, expected: string): boolean {
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}

export function validOpaqueValue(value: string): boolean {
  if (value.length !== OPAQUE_VALUE_LENGTH || !/^[A-Za-z0-9_-]+$/u.test(value)) return false;
  try {
    return Buffer.from(value, 'base64url').length === 32;
  } catch {
    return false;
  }
}

export async function hashPassword(password: string, salt = randomBytes(16)): Promise<string> {
  const digest = await derivePasswordKey(password, salt, PASSWORD_SCRYPT_N, PASSWORD_SCRYPT_R, PASSWORD_SCRYPT_P);
  return [
    'scrypt',
    PASSWORD_SCRYPT_N,
    PASSWORD_SCRYPT_R,
    PASSWORD_SCRYPT_P,
    salt.toString('base64url'),
    digest.toString('base64url'),
  ].join('$');
}

export async function verifyPassword(password: string, encodedHash: string): Promise<boolean> {
  const parsed = parsePasswordHash(encodedHash);
  if (!parsed) return false;
  const actual = await derivePasswordKey(password, parsed.salt, parsed.n, parsed.r, parsed.p);
  return timingSafeEqual(actual, parsed.digest);
}

function parsePasswordHash(value: string): {
  n: number;
  r: number;
  p: number;
  salt: Buffer;
  digest: Buffer;
} | undefined {
  const [algorithm, rawN, rawR, rawP, rawSalt, rawDigest, extra] = value.split('$');
  const n = Number(rawN);
  const r = Number(rawR);
  const p = Number(rawP);
  if (
    algorithm !== 'scrypt'
    || extra !== undefined
    || n !== PASSWORD_SCRYPT_N
    || r !== PASSWORD_SCRYPT_R
    || p !== PASSWORD_SCRYPT_P
    || !rawSalt
    || !rawDigest
  ) return undefined;
  try {
    const salt = Buffer.from(rawSalt, 'base64url');
    const digest = Buffer.from(rawDigest, 'base64url');
    if (salt.length !== 16 || digest.length !== PASSWORD_KEY_LENGTH) return undefined;
    return { n, r, p, salt, digest };
  } catch {
    return undefined;
  }
}

async function derivePasswordKey(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, PASSWORD_KEY_LENGTH, {
      N: n,
      r,
      p,
      maxmem: 32 * 1024 * 1024,
    }, (error, result) => {
      if (error) reject(error);
      else resolve(Buffer.from(result));
    });
  });
}
