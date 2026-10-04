/** Forms owns the lifetime and storage limits of unsubmitted answers. */
export const formDraftPolicy = Object.freeze({
  lifetimeMs: 30 * 24 * 60 * 60 * 1000,
  futureSkewMs: 30_000,
  maximumPerMemberSite: 100,
  maximumPayloadBytes: 300_000,
  cleanupBatch: 100,
});

const tokenPattern = /^([0-9]{13})\.([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/u;

export function formDraftExpiry(token: unknown, now = Date.now()): number | null {
  if (typeof token !== 'string' || !Number.isSafeInteger(now)) return null;
  const match = tokenPattern.exec(token);
  if (!match) return null;
  const created = Number(match[1]);
  const expires = created + formDraftPolicy.lifetimeMs;
  return created > now + formDraftPolicy.futureSkewMs || expires <= now ? null : expires;
}

export function createFormDraftToken(now = Date.now()): string {
  if (!Number.isSafeInteger(now) || String(now).length !== 13) throw new Error('Invalid draft time.');
  return `${now}.${crypto.randomUUID()}`;
}
