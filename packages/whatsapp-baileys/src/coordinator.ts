import { WhatsAppBaileysUnavailableError } from './errors.ts';

const DEFAULT_MAXIMUM_SOCKETS = 4;
const MAXIMUM_QUEUED_OPERATIONS = 128;
export const WHATSAPP_BAILEYS_QUEUE_WAIT_TIMEOUT_MS = 30_000;

export class WhatsAppBaileysSocketCoordinator {
  readonly #maximumSockets: number;
  readonly #queueWaitTimeoutMs: number;
  readonly #channelTails = new Map<string, Promise<void>>();
  readonly #waiters: Array<{ resolve(): void; reject(error: Error): void; timeout: NodeJS.Timeout }> = [];
  #activeSockets = 0;
  #queuedOperations = 0;

  constructor(
    maximumSockets = DEFAULT_MAXIMUM_SOCKETS,
    queueWaitTimeoutMs = WHATSAPP_BAILEYS_QUEUE_WAIT_TIMEOUT_MS,
  ) {
    if (!Number.isSafeInteger(maximumSockets) || maximumSockets < 1 || maximumSockets > 16) {
      throw new Error('The WhatsApp socket limit must be between 1 and 16.');
    }
    if (!Number.isSafeInteger(queueWaitTimeoutMs) || queueWaitTimeoutMs < 10 || queueWaitTimeoutMs > 30_000) {
      throw new Error('The WhatsApp socket queue timeout must be between 10ms and 30s.');
    }
    this.#maximumSockets = maximumSockets;
    this.#queueWaitTimeoutMs = queueWaitTimeoutMs;
  }

  async run<T>(channelId: string, operation: () => Promise<T>): Promise<T> {
    if (this.#queuedOperations >= MAXIMUM_QUEUED_OPERATIONS) {
      throw new WhatsAppBaileysUnavailableError();
    }
    this.#queuedOperations += 1;
    const prior = this.#channelTails.get(channelId) ?? Promise.resolve();
    let releaseChannel!: () => void;
    const channelGate = new Promise<void>((resolve) => { releaseChannel = resolve; });
    const tail = prior.catch(() => undefined).then(() => channelGate);
    this.#channelTails.set(channelId, tail);
    let acquired = false;
    try {
      await waitWithTimeout(prior.catch(() => undefined), this.#queueWaitTimeoutMs);
      await this.#acquireSocket();
      acquired = true;
      return await operation();
    } finally {
      if (acquired) this.#releaseSocket();
      releaseChannel();
      if (this.#channelTails.get(channelId) === tail) this.#channelTails.delete(channelId);
      this.#queuedOperations -= 1;
    }
  }

  async #acquireSocket(): Promise<void> {
    if (this.#activeSockets < this.#maximumSockets) {
      this.#activeSockets += 1;
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const waiter = {
        resolve,
        reject,
        timeout: setTimeout(() => {
          const index = this.#waiters.indexOf(waiter);
          if (index >= 0) this.#waiters.splice(index, 1);
          reject(new WhatsAppBaileysUnavailableError());
        }, this.#queueWaitTimeoutMs),
      };
      waiter.timeout.unref();
      this.#waiters.push(waiter);
    });
    this.#activeSockets += 1;
  }

  #releaseSocket(): void {
    this.#activeSockets -= 1;
    const waiter = this.#waiters.shift();
    if (waiter) {
      clearTimeout(waiter.timeout);
      waiter.resolve();
    }
  }
}

function waitWithTimeout(operation: Promise<void>, timeoutMs: number): Promise<void> {
  let timeout: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => reject(new WhatsAppBaileysUnavailableError()), timeoutMs);
    timeout.unref();
  });
  return Promise.race([operation, expired]).finally(() => {
    if (timeout) clearTimeout(timeout);
  });
}
