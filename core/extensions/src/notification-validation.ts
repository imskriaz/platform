const encoder = new TextEncoder();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

/** Shared transport constraints for server delivery and browser authoring. */
export function normalizeMailRecipient(value: string): string {
  const recipient = value.trim();
  if (encoder.encode(recipient).byteLength > 254 || !emailPattern.test(recipient)) throw new TypeError('The mail recipient is invalid.');
  const separator = recipient.lastIndexOf('@');
  return `${recipient.slice(0, separator)}@${recipient.slice(separator + 1).toLowerCase()}`;
}

export function validateNotificationText(subject: string, body: unknown): void {
  const normalizedSubject = subject.trim();
  if (normalizedSubject.length === 0 || encoder.encode(normalizedSubject).byteLength > 240) throw new TypeError('The notification subject is invalid.');
  if (typeof body !== 'string' || body.trim().length === 0) throw new TypeError('The notification body is required.');
  if (encoder.encode(body).byteLength > 16_384) throw new TypeError('The notification body is too large.');
}
