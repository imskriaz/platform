/** Returns a string value from form/control callbacks without leaking non-text values. */
export function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
