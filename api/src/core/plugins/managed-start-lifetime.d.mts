import type { ManagedChannelConnectionStartContext } from '@platform/notification-contracts';
export function runManagedStart<T>(
  start: (context: ManagedChannelConnectionStartContext) => Promise<T>,
  signal: AbortSignal,
  deadlineAt: number,
  publish?: (value: T) => Promise<void>,
): Promise<T>;
