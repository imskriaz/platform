import type { FieldDefinition } from './types.ts';

export const monthValueBounds = Object.freeze({ monthMinimum: '0001-01', monthMaximum: '9999-12' });

export function normalizedMonth(value: unknown): string {
  if (typeof value !== 'string') throw new TypeError('Invalid month.');
  const candidate = value.normalize('NFC').trim();
  if (!/^[0-9]{4}-(?:0[1-9]|1[0-2])$/u.test(candidate)
    || candidate < monthValueBounds.monthMinimum
    || candidate > monthValueBounds.monthMaximum) {
    throw new TypeError('Invalid month.');
  }
  return candidate;
}

export function validMonthDefault(field: FieldDefinition): boolean {
  if (field.field_type !== 'month' || !field.default) return true;
  if (field.default.type !== 'custom' && field.default.type !== 'entries') return true;
  const value = field.default.type === 'custom' && field.default.value !== undefined ? field.default.value : field.default.entries?.[0]?.value;
  if (value === undefined || value === null || value === '') return true;
  try { normalizedMonth(value); return true; }
  catch { return false; }
}
