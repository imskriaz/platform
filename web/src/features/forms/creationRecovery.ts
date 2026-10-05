const commandPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;

/** Only identity survives reload; form names stay out of URLs and storage. */
export function pendingFormCreation(hash: string): string | null {
  const values = new URLSearchParams(hash.replace(/^#/u, '')).getAll('form-create');
  return values.length === 1 && commandPattern.test(values[0]!) ? values[0]! : null;
}

export function formCreationFragment(hash: string, commandKey: string | null): string {
  const parameters = new URLSearchParams(hash.replace(/^#/u, ''));
  if (commandKey) parameters.set('form-create', commandKey);
  else parameters.delete('form-create');
  const value = parameters.toString();
  return value ? `#${value}` : '';
}
