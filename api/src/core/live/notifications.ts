import { Client } from 'pg';
import { databaseConfiguration } from '../../database/pool.ts';
import { parseLiveChange, type InternalLiveChange } from '@platform/extensions/live-events';

/** One dedicated LISTEN connection; lost announcements require HTTP resync. */
export class LiveNotificationListener {
  private client?: Client;
  private retry?: NodeJS.Timeout;
  private stopped = true;
  private connecting?: Promise<void>;
  private generation = 0;
  private attempts = 0;
  private readonly change: (event: InternalLiveChange) => void;
  private readonly state: (ready: boolean) => void;
  private readonly createClient: () => Client;

  constructor(change: (event: InternalLiveChange) => void,
    state: (ready: boolean) => void,
    createClient = () => new Client(databaseConfiguration(process.env.DATABASE_URL))) {
    this.change = change; this.state = state; this.createClient = createClient;
  }

  start(): void { if (!this.stopped) return; this.stopped = false; void this.connect(); }

  private async connect(): Promise<void> {
    if (this.stopped || this.connecting) return;
    const generation = ++this.generation;
    this.connecting = (async () => {
      let client: Client | undefined;
      try {
        client = this.createClient();
        this.client = client;
        const lost = () => { if (generation === this.generation && !this.stopped) this.reconnect(); };
        client.on('error', lost);
        client.on('end', lost);
        client.on('notification', (notification) => {
          if (generation !== this.generation || notification.channel !== 'platform_live' || !notification.payload) return;
          const event = parseLiveChange(notification.payload);
          if (event) this.change(event);
        });
        await client.connect();
        await client.query('LISTEN platform_live');
        if (this.stopped || generation !== this.generation) { await client.end(); return; }
        this.attempts = 0;
        this.state(true);
      } catch {
        if (client) await client.end().catch(() => {});
        if (!this.stopped && generation === this.generation) this.reconnect();
      } finally { this.connecting = undefined; }
    })();
    await this.connecting;
  }

  private reconnect(): void {
    this.state(false);
    this.generation += 1;
    const client = this.client;
    this.client = undefined;
    void client?.end().catch(() => {});
    if (this.retry || this.stopped) return;
    const delay = Math.min(30_000, 500 * 2 ** Math.min(this.attempts++, 6));
    this.retry = setTimeout(() => {
      this.retry = undefined;
      const previous = this.connecting;
      if (previous) void previous.then(() => this.connect(), () => this.connect());
      else void this.connect();
    }, delay);
    this.retry.unref();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.generation += 1;
    if (this.retry) clearTimeout(this.retry);
    this.retry = undefined;
    this.state(false);
    const client = this.client;
    this.client = undefined;
    await client?.end().catch(() => {});
    await this.connecting;
  }
}
