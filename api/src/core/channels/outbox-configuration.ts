export type NotificationOutboxResourceConfiguration = Readonly<{
  activeCapacity: number;
  retainedPayloadCapacity: number;
}>;

export const NOTIFICATION_OUTBOX_RESOURCE_DEFAULTS: NotificationOutboxResourceConfiguration = Object.freeze({
  activeCapacity: 10_000,
  retainedPayloadCapacity: 20_000,
});

/** Per-Network delivery work/payload ceilings; inbox records retain their own lifecycle. */
export function notificationOutboxResourceConfiguration(environment: NodeJS.ProcessEnv = process.env): NotificationOutboxResourceConfiguration {
  const configuration = {
    activeCapacity: capacity(environment.NOTIFICATION_OUTBOX_ACTIVE_CAPACITY, NOTIFICATION_OUTBOX_RESOURCE_DEFAULTS.activeCapacity),
    retainedPayloadCapacity: capacity(environment.NOTIFICATION_OUTBOX_RETAINED_PAYLOAD_CAPACITY, NOTIFICATION_OUTBOX_RESOURCE_DEFAULTS.retainedPayloadCapacity),
  };
  if (configuration.retainedPayloadCapacity < configuration.activeCapacity) {
    throw new Error('Notification retained payload capacity must cover active delivery capacity.');
  }
  return Object.freeze(configuration);
}

function capacity(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  if (!/^\d+$/u.test(raw)) throw new Error('Notification outbox capacity must be an integer.');
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > 1_000_000) throw new Error('Notification outbox capacity is out of range.');
  return value;
}
