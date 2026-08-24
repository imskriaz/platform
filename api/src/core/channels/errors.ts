export class NotificationDeliveryError extends Error {}

export class InvalidNotificationError extends NotificationDeliveryError {
  constructor(message = 'The notification is invalid.') {
    super(message);
  }
}

export class NotificationChannelUnavailableError extends NotificationDeliveryError {
  constructor() {
    super('No enabled notification channel is available for this Network.');
  }
}

export class NotificationDriverUnavailableError extends NotificationDeliveryError {
  constructor() {
    super('The configured notification driver is unavailable.');
  }
}

export class NotificationIdempotencyConflictError extends NotificationDeliveryError {
  constructor() {
    super('The notification idempotency key was already used for different content.');
  }
}

export class NotificationRevisionConflictError extends InvalidNotificationError {
  constructor() {
    super('The channel configuration revision is stale.');
  }
}

export class NotificationCredentialUnavailableError extends NotificationDeliveryError {
  constructor() {
    super('The notification credential encryption key is unavailable.');
  }
}

export class NotificationEncryptionKeyUnavailableError extends NotificationDeliveryError {
  constructor() {
    super('Notification encryption key material is unavailable.');
  }
}

export class InvalidEncryptedNotificationError extends NotificationDeliveryError {
  constructor() {
    super('The encrypted notification payload is invalid.');
  }
}
