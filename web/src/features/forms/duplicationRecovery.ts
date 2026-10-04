export type PendingFormCopy = { sourceId: string; commandKey: string };

const commandPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;

/** The fragment carries identity only; it never carries settings or recipients. */
export function pendingFormCopy(hash: string): PendingFormCopy | null {
  const value = new URLSearchParams(hash.replace(/^#/u, '')).get('form-copy');
  if (!value) return null;
  const [sourceId, commandKey, extra] = value.split('.');
  return sourceId && /^[1-9][0-9]{0,18}$/u.test(sourceId) && commandKey && commandPattern.test(commandKey) && extra === undefined
    ? { sourceId, commandKey } : null;
}

export function formCopyFragment(hash: string, command: PendingFormCopy | null): string {
  const params = new URLSearchParams(hash.replace(/^#/u, ''));
  if (command) params.set('form-copy', `${command.sourceId}.${command.commandKey}`);
  else params.delete('form-copy');
  return params.size ? `#${params}` : '';
}
