import { InvalidNotificationInputError } from './errors.ts';
import type {
  NotificationListInput,
  NotificationListStatus,
  NotificationReadAllInput,
  NotificationStateInput,
  NotificationStatus,
} from './types.ts';

const POSITIVE_ID = /^[1-9][0-9]*$/u;
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/u;

export function notificationListInput(
  status: string | null,
  beforeId: string | null,
  limit: number,
): NotificationListInput {
  const normalizedStatus = status ?? 'inbox';
  if (!notificationListStatus(normalizedStatus) || (beforeId !== null && !positiveId(beforeId))) {
    throw new InvalidNotificationInputError();
  }
  return {
    status: normalizedStatus,
    ...(beforeId === null ? {} : { beforeId }),
    limit,
  };
}

export function notificationStateInput(value: unknown): NotificationStateInput {
  if (!isRecord(value) || !notificationStatus(value.status) || !validRevision(value.revision)) {
    throw new InvalidNotificationInputError();
  }
  return { status: value.status, revision: value.revision };
}

export function notificationReadAllInput(value: unknown): NotificationReadAllInput {
  if (!isRecord(value) || !positiveId(value.through_id)) {
    throw new InvalidNotificationInputError();
  }
  return { throughId: value.through_id };
}

export function positiveId(value: unknown): value is string {
  return typeof value === 'string' && POSITIVE_ID.test(value);
}

function notificationListStatus(value: string): value is NotificationListStatus {
  return ['inbox', 'unread', 'archived'].includes(value);
}

function notificationStatus(value: unknown): value is NotificationStatus {
  return typeof value === 'string' && ['unread', 'read', 'archived'].includes(value);
}

function validRevision(value: unknown): value is string {
  return typeof value === 'string'
    && value.length <= 40
    && ISO_TIMESTAMP.test(value)
    && !Number.isNaN(Date.parse(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
