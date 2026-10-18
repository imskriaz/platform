const POSTGRESQL_BIGINT_MINIMUM = -9_223_372_036_854_775_808n;
const POSTGRESQL_BIGINT_MAXIMUM = 9_223_372_036_854_775_807n;
const MAXIMUM_NUMERIC_LENGTH = 4_000;

export function normalizedInteger(value: unknown): string {
  const candidate = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value;
  if (typeof candidate !== 'string' || candidate.length > MAXIMUM_NUMERIC_LENGTH || !/^-?[0-9]+$/u.test(candidate)) {
    throw new TypeError('Invalid integer.');
  }
  const parsed = BigInt(candidate);
  if (parsed < POSTGRESQL_BIGINT_MINIMUM || parsed > POSTGRESQL_BIGINT_MAXIMUM) {
    throw new TypeError('Integer exceeds PostgreSQL bounds.');
  }
  return parsed.toString();
}

export function normalizedDecimal(value: unknown): string {
  const candidate = typeof value === 'number' && Number.isFinite(value) ? decimalNumberString(value) : value;
  if (typeof candidate !== 'string' || candidate.length > MAXIMUM_NUMERIC_LENGTH || !/^-?[0-9]+(?:\.[0-9]+)?$/u.test(candidate)) {
    throw new TypeError('Invalid decimal.');
  }
  const unsigned = candidate.startsWith('-') ? candidate.slice(1) : candidate;
  const [integer = '', fraction = ''] = unsigned.split('.');
  if (integer.length + fraction.length > 38 || fraction.length > 12) {
    throw new TypeError('Decimal exceeds submission bounds.');
  }
  const normalizedIntegerPart = integer.replace(/^0+(?=[0-9])/u, '');
  const normalizedFraction = fraction.replace(/0+$/u, '');
  const magnitude = normalizedFraction ? `${normalizedIntegerPart}.${normalizedFraction}` : normalizedIntegerPart;
  return candidate.startsWith('-') && magnitude !== '0' ? `-${magnitude}` : magnitude;
}

/** Compare decimal digits without rounding or allocating exponent-sized strings. */
export function compareNumericValues(left: unknown, right: unknown): -1 | 0 | 1 | undefined {
  const a = numericParts(left); const b = numericParts(right);
  if (!a || !b) return undefined;
  if (a.sign !== b.sign) return a.sign < b.sign ? -1 : 1;
  if (a.sign === 0) return 0;
  let magnitude: -1 | 0 | 1;
  if (a.order !== b.order) magnitude = a.order < b.order ? -1 : 1;
  else {
    const width = Math.max(a.digits.length, b.digits.length);
    const aDigits = a.digits.padEnd(width, '0'); const bDigits = b.digits.padEnd(width, '0');
    magnitude = aDigits === bDigits ? 0 : aDigits < bDigits ? -1 : 1;
  }
  if (a.sign === -1 && magnitude !== 0) return magnitude === -1 ? 1 : -1;
  return magnitude;
}

type NumericParts = { sign: -1 | 0 | 1; digits: string; order: bigint };

function numericParts(value: unknown): NumericParts | undefined {
  if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) return undefined;
  const source = String(value);
  if (source.length > MAXIMUM_NUMERIC_LENGTH) return undefined;
  const candidate = source.trim();
  if (!candidate) return undefined;
  const match = /^([+-]?)(?:([0-9]+)(?:\.([0-9]*))?|\.([0-9]+))(?:[eE]([+-]?[0-9]+))?$/u.exec(candidate);
  if (!match) return undefined;
  const fraction = match[3] ?? match[4] ?? '';
  const digits = `${match[2] ?? ''}${fraction}`.replace(/^0+/u, '');
  if (!digits) return { sign: 0, digits: '0', order: 0n };
  return {
    sign: match[1] === '-' ? -1 : 1,
    digits: digits.replace(/0+$/u, ''),
    order: BigInt(digits.length - fraction.length) + BigInt(match[5] ?? '0'),
  };
}

function decimalNumberString(value: number): string {
  const candidate = String(value);
  if (!/[eE]/u.test(candidate)) return candidate;
  const parts = numericParts(candidate)!;
  const fractionLength = BigInt(parts.digits.length) - parts.order;
  if (fractionLength > 12n || (parts.order > 0n ? parts.order : 1n) + (fractionLength > 0n ? fractionLength : 0n) > 38n) {
    throw new TypeError('Decimal exceeds submission bounds.');
  }
  const point = Number(parts.order);
  const magnitude = point <= 0 ? `0.${'0'.repeat(-point)}${parts.digits}`
    : point >= parts.digits.length ? parts.digits.padEnd(point, '0')
    : `${parts.digits.slice(0, point)}.${parts.digits.slice(point)}`;
  return parts.sign === -1 ? `-${magnitude}` : magnitude;
}
