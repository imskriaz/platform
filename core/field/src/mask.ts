import { compareNumericValues, normalizedDecimal } from './numeric.ts';
import type { FieldDefinition } from './types.ts';

export const fieldMaskLimits = Object.freeze({ length: 160 });
type MaskToken = { kind: 'digit' | 'letter' | 'alphanumeric' | 'literal'; value: string };

function tokens(mask: string): MaskToken[] {
  if (!mask || mask.length > fieldMaskLimits.length) throw new TypeError('Invalid input mask.');
  const result: MaskToken[] = [];
  let escaped = false;
  for (const value of mask) {
    if (!escaped && value === '\\') { escaped = true; continue; }
    const kind = escaped ? 'literal' : value === '9' ? 'digit' : value === 'A' ? 'letter' : value === '*' ? 'alphanumeric' : 'literal';
    if (/[\u0000-\u001f\u007f]/u.test(value)) throw new TypeError('Invalid input mask.');
    result.push({ kind, value }); escaped = false;
  }
  if (escaped || !result.some((token) => token.kind !== 'literal')) throw new TypeError('Invalid input mask.');
  return result;
}

export function fieldMaskSupported(field: Pick<FieldDefinition, 'field_type' | 'input'>): boolean {
  const mask = field.input.mask;
  if (!mask) return true;
  if (mask === 'currency' || mask === 'percentage') return field.field_type === 'number';
  if (mask === 'time') return field.field_type === 'text';
  if (!['text', 'phone'].includes(field.field_type)) return false;
  try {
    const parsed = tokens(mask);
    if (field.field_type === 'phone') return parsed[0]?.value === '+' && parsed.filter((token) => token.kind === 'digit').length >= 2
      && parsed.filter((token) => token.kind === 'digit').length <= 15 && parsed.every((token) => token.kind === 'digit' || (token.kind === 'literal' && /^[+ ().-]$/u.test(token.value)));
    return true;
  } catch { return false; }
}

/** Fixed tokens are 9 (digit), A (ASCII letter), * (either); backslash escapes a literal. */
export function normalizeFieldMaskValue(mask: string, value: unknown, complete = true): string {
  if (mask === 'currency' || mask === 'percentage') {
    const normalized = normalizedDecimal(value);
    if (mask === 'currency' && (normalized.split('.')[1]?.length ?? 0) > 2) throw new TypeError('Invalid currency precision.');
    if (mask === 'percentage' && (compareNumericValues(normalized, 0) === -1 || compareNumericValues(normalized, 100) === 1)) throw new TypeError('Invalid percentage.');
    return normalized;
  }
  if (typeof value !== 'string' || value.length > 4_000) throw new TypeError('Invalid masked value.');
  if (mask === 'time') {
    const normalized = value.trim();
    if (complete && !/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/u.test(normalized)) throw new TypeError('Invalid time.');
    return normalized;
  }
  const pattern = tokens(mask); const input = [...value.normalize('NFC').trim()];
  let index = 0; let result = '';
  for (const token of pattern) {
    if (index === input.length) { if (complete) throw new TypeError('Incomplete masked value.'); break; }
    if (token.kind === 'literal') {
      result += token.value;
      if (input[index] === token.value) index++;
      continue;
    }
    const candidate = input[index]!;
    const valid = token.kind === 'digit' ? /^[0-9]$/u.test(candidate)
      : token.kind === 'letter' ? /^[A-Za-z]$/u.test(candidate) : /^[A-Za-z0-9]$/u.test(candidate);
    if (!valid) throw new TypeError('Invalid masked value.');
    result += candidate; index++;
  }
  if (index !== input.length) throw new TypeError('Masked value exceeds its bound.');
  return result;
}

export function fieldMaskInputMode(mask: string): 'numeric' | 'decimal' | 'text' | undefined {
  if (!mask) return undefined;
  if (mask === 'currency' || mask === 'percentage') return 'decimal';
  if (mask === 'time') return 'numeric';
  try { return tokens(mask).every((token) => token.kind === 'digit' || token.kind === 'literal') ? 'numeric' : 'text'; }
  catch { return undefined; }
}
