import assert from 'node:assert/strict';
import test from 'node:test';
import { WhatsAppBaileysSocketCoordinator } from './coordinator.ts';
import { WhatsAppBaileysAdminService } from './service.ts';
import { WhatsAppBaileysStateUnavailableError, WhatsAppBaileysUnavailableError } from './errors.ts';
import type {
  AuthenticationCreds,
  WhatsAppBaileysAdapter,
  WhatsAppBaileysAuthStore,
  WhatsAppBaileysConnectionUpdate,
  WhatsAppBaileysSocket,
  WhatsAppBaileysStateRepositoryContract,
} from './types.ts';
import type { ManagedChannelConnectionStartContext, PluginCredentialBinding, PluginCredentialVault } from '@platform/notification-contracts';

const scope = { networkId: '3', platformAdmin: false, networkAdmin: true };
const credentialVault: PluginCredentialVault = {
  async seal(binding: PluginCredentialBinding, plaintext: string) {
    return Buffer.from(JSON.stringify({ binding, plaintext }), 'utf8').toString('base64url');
  },
  async open(binding: PluginCredentialBinding, ciphertext: string) {
    const decoded = JSON.parse(Buffer.from(ciphertext, 'base64url').toString('utf8')) as {
      binding: PluginCredentialBinding;
      plaintext: string;
    };
    assert.deepEqual(decoded.binding, binding);
    return decoded.plaintext;
  },
};
const channel = {
  id: '8', networkId: '3', channelKey: 'core.whatsapp', type: 'whatsapp' as const,
  driverKey: 'whatsapp-baileys.web', revision: '2',
};

class FakeSocket implements WhatsAppBaileysSocket {
  connection?: (update: WhatsAppBaileysConnectionUpdate) => void;
  credentials?: (update: Partial<AuthenticationCreds>) => void;
  closed = 0;
  logoutCalls = 0;
  pairingDigits?: string;
  readonly scenario: 'qr' | 'code' | 'open' | 'double-open' | 'silent';

  constructor(scenario: 'qr' | 'code' | 'open' | 'double-open' | 'silent') {
    this.scenario = scenario;
  }

  onConnectionUpdate(listener: (update: WhatsAppBaileysConnectionUpdate) => void): () => void {
    this.connection = listener;
    queueMicrotask(() => {
      if (this.scenario === 'qr') listener({ qr: 'bounded-qr-payload' });
      if (this.scenario === 'open' || this.scenario === 'double-open') {
        this.credentials?.({ registered: true });
        listener({ qr: 'bounded-qr-payload' });
        queueMicrotask(() => {
          listener({ connection: 'open' });
          if (this.scenario === 'double-open') listener({ connection: 'open' });
        });
      }
    });
    return () => { this.connection = undefined; };
  }

  onCredentialsUpdate(listener: (update: Partial<AuthenticationCreds>) => void): () => void {
    this.credentials = listener;
    return () => { this.credentials = undefined; };
  }

  async requestPairingCode(phoneDigits: string): Promise<string> {
    this.pairingDigits = phoneDigits;
    return '1234-5678';
  }

  async waitUntilOpen(): Promise<void> {}
  async sendText(): Promise<string> { return 'message'; }
  async logout(): Promise<void> { this.logoutCalls += 1; }
  async close(): Promise<void> { this.closed += 1; }
}

function fixture(scenario: FakeSocket['scenario']) {
  const socket = new FakeSocket(scenario);
  let connected = false;
  let releases = 0;
  let clears = 0;
  let markConnectedCalls = 0;
  let pairingAttemptCiphertext: string | undefined;
  const repository = {
    status: async () => ({
      channel, source: 'network', sourceNetworkId: '3', revision: connected ? '3' : '2',
      available: true, connected,
      ...(pairingAttemptCiphertext === undefined ? {} : { pairingAttemptCiphertext }),
    }),
    preparePairing: async () => channel,
    savePairingAttempt: async (_channel: unknown, _owner: string, ciphertext: string) => {
      pairingAttemptCiphertext = ciphertext;
    },
    markConnected: async () => {
      markConnectedCalls += 1; connected = true; pairingAttemptCiphertext = undefined; return '3';
    },
    disconnect: async () => { connected = false; pairingAttemptCiphertext = undefined; return '4'; },
    releaseLease: async () => { releases += 1; pairingAttemptCiphertext = undefined; },
    clearAuthState: async () => {
      clears += 1; connected = false; pairingAttemptCiphertext = undefined;
    },
  } as unknown as WhatsAppBaileysStateRepositoryContract;
  const adapter = { connect: () => socket } as unknown as WhatsAppBaileysAdapter;
  const auth = {
    state: { creds: { registered: false }, keys: {} },
    updateCredentials: async (update: Partial<AuthenticationCreds>) => {
      Object.assign(auth.state.creds, update);
    },
    flush: async () => undefined,
  } as unknown as WhatsAppBaileysAuthStore;
  return {
    socket,
    repository,
    adapter,
    auth,
    state: () => ({ connected, releases, clears, markConnectedCalls }),
    service: (lifetimeMs = 1_000, artifactWaitMs = 20) => new WhatsAppBaileysAdminService(
      repository,
      adapter,
      new WhatsAppBaileysSocketCoordinator(1, 20),
      credentialVault,
      async () => auth,
      { lifetimeMs, artifactWaitMs },
    ),
  };
}

test('returns a bounded encrypted pairing code and sends canonical phone digits to Baileys', async () => {
  const testRuntime = fixture('code');
  const service = testRuntime.service();
  const status = await service.startPairing(scope, {
    method: 'pairing_code', phoneNumber: '+8801700000000', revision: '1',
  });
  assert.equal(status.state, 'awaiting_pairing');
  assert.equal(status.pairingCode, '1234-5678');
  assert.ok((status.pairingCode?.length ?? 99) <= 16);
  assert.equal(testRuntime.socket.pairingDigits, '8801700000000');
  const distributed = await testRuntime.service().status(scope);
  assert.equal(distributed.state, 'awaiting_pairing');
  assert.equal(distributed.pairingCode, '1234-5678');
  await service.disconnect(scope, { revision: '2' });
  assert.equal(testRuntime.socket.logoutCalls, 1);
  assert.equal(testRuntime.socket.closed, 1);
});

function execution(deadlineAt = Date.now() + 1_000) {
  const controller = new AbortController();
  const tasks: Promise<void>[] = [];
  const context: ManagedChannelConnectionStartContext = {
    signal: controller.signal, deadlineAt,
    waitUntil(task) { tasks.push(task); void task.catch(() => undefined); },
  };
  return { context, controller, tasks };
}

test('host owns the complete socket lifetime after QR response through delayed credential persistence', async () => {
  const runtime = fixture('qr');
  const service = runtime.service();
  const host = execution();
  const attemptId = 'a'.repeat(32);
  let leaseOwner: string | undefined;
  runtime.repository.preparePairing = async (_scope, _revision, owner) => { leaseOwner = owner; return channel; };
  const status = await service.startPairing({ ...scope, connectionAttemptId: attemptId }, { method: 'qr', revision: '1' }, host.context);
  assert.equal(leaseOwner, attemptId);
  assert.equal(status.state, 'awaiting_scan');
  assert.equal(host.tasks.length, 1);
  assert.equal(runtime.socket.closed, 0);
  await assert.rejects(service.startPairing(scope, { method: 'qr', revision: '1' }));
  runtime.socket.credentials?.({ registered: true });
  runtime.socket.connection?.({ connection: 'open' });
  await host.tasks[0];
  assert.equal(runtime.state().markConnectedCalls, 1);
  assert.equal(runtime.socket.closed, 1);
  assert.equal(runtime.socket.connection, undefined);
  assert.equal(runtime.socket.credentials, undefined);
  host.controller.abort();
  assert.equal(runtime.state().clears, 0);
});

test('host cancellation after artifact closes and drains the actual pairing task', async () => {
  const runtime = fixture('qr');
  const host = execution();
  const service = runtime.service();
  await service.startPairing(scope, { method: 'qr', revision: '1' }, host.context);
  host.controller.abort();
  await assert.rejects(host.tasks[0]!);
  assert.equal(runtime.socket.closed, 1);
  assert.equal(runtime.state().releases, 1);
  assert.equal(runtime.socket.connection, undefined);
  assert.equal(runtime.socket.credentials, undefined);
});

test('late adapter completion after startup cancellation is closed before registered task settles', async () => {
  const runtime = fixture('qr');
  let connected!: () => void;
  const pending = new Promise<void>((resolve) => { connected = resolve; });
  runtime.adapter.connect = async () => { await pending; return runtime.socket; };
  const host = execution();
  const request = runtime.service().startPairing(scope, { method: 'qr', revision: '1' }, host.context);
  const rejected = assert.rejects(request);
  await new Promise((resolve) => setImmediate(resolve));
  host.controller.abort();
  await rejected;
  assert.equal(runtime.socket.closed, 0);
  connected();
  await assert.rejects(host.tasks[0]!);
  assert.equal(runtime.socket.closed, 1);
  assert.equal(runtime.state().releases, 1);
  assert.equal(runtime.state().markConnectedCalls, 0);
});

test('registration rejection cancels a queued task before channel preparation', async () => {
  const runtime = fixture('qr');
  let prepared = 0;
  runtime.repository.preparePairing = async () => { prepared += 1; return channel; };
  const host = execution();
  host.context.waitUntil = () => { throw new Error('registration closed'); };
  await assert.rejects(runtime.service().startPairing(scope, { method: 'qr', revision: '1' }, host.context), /registration closed/u);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(prepared, 0);
  assert.equal(runtime.socket.closed, 0);
});

test('host deadline retains its original expiry and closes a returned artifact lifetime', async () => {
  const runtime = fixture('qr');
  const host = execution(Date.now() + 40);
  const keepAlive = setTimeout(() => undefined, 80);
  try {
    const status = await runtime.service().startPairing(scope, { method: 'qr', revision: '1' }, host.context);
    assert.equal(Date.parse(status.expiresAt!), host.context.deadlineAt);
    await assert.rejects(host.tasks[0]!);
    assert.equal(runtime.socket.closed, 1);
  } finally { clearTimeout(keepAlive); }
});

test('pre-aborted host never registers or starts a pairing task', async () => {
  const runtime = fixture('qr');
  const host = execution();
  host.controller.abort();
  await assert.rejects(runtime.service().startPairing(scope, { method: 'qr', revision: '1' }, host.context));
  assert.equal(host.tasks.length, 0);
  assert.equal(runtime.socket.closed, 0);
});

test('initial artifact timeout retains host ownership until a late socket closes', async () => {
  const runtime = fixture('qr');
  let finishConnect!: () => void;
  const connecting = new Promise<void>((resolve) => { finishConnect = resolve; });
  runtime.adapter.connect = async () => { await connecting; return runtime.socket; };
  const host = execution();
  const service = runtime.service(1_000, 10);
  await assert.rejects(service.startPairing(scope, { method: 'qr', revision: '1' }, host.context));
  await assert.rejects(service.startPairing(scope, { method: 'qr', revision: '1' }));
  finishConnect();
  await assert.rejects(host.tasks[0]!);
  assert.equal(runtime.socket.closed, 1);
  assert.equal(runtime.state().markConnectedCalls, 0);
});

test('failed active disconnect still settles pairing and removes listeners', async () => {
  const runtime = fixture('qr');
  const host = execution();
  const service = runtime.service();
  await service.startPairing(scope, { method: 'qr', revision: '1' }, host.context);
  runtime.repository.disconnect = async () => { throw new Error('storage unavailable'); };
  await assert.rejects(service.disconnect(scope, { revision: '2' }), /storage unavailable/u);
  await assert.rejects(host.tasks[0]!);
  assert.equal(runtime.socket.closed, 1);
  assert.equal(runtime.socket.connection, undefined);
  assert.equal(runtime.socket.credentials, undefined);
});

test('physical close failure rejects host settlement instead of claiming successful release', async () => {
  const runtime = fixture('qr');
  runtime.socket.close = async () => { throw new Error('close failed'); };
  const host = execution();
  await runtime.service().startPairing(scope, { method: 'qr', revision: '1' }, host.context);
  host.controller.abort();
  await assert.rejects(host.tasks[0]!, /close failed/u);
  assert.equal(runtime.state().releases, 0);
  assert.equal(runtime.socket.connection, undefined);
  assert.equal(runtime.socket.credentials, undefined);
});

test('shares QR rotations across instances through an encrypted lease-fenced snapshot', async () => {
  const testRuntime = fixture('qr');
  const firstInstance = testRuntime.service(100, 20);
  const first = await firstInstance.startPairing(scope, { method: 'qr', revision: '1' });
  assert.equal(first.qrCode, 'bounded-qr-payload');

  const secondInstance = testRuntime.service(100, 20);
  const distributed = await secondInstance.status(scope);
  assert.equal(distributed.state, 'awaiting_scan');
  assert.equal(distributed.qrCode, 'bounded-qr-payload');
  const stored = await testRuntime.repository.status(scope);
  assert.doesNotMatch(stored.pairingAttemptCiphertext ?? '', /bounded-qr-payload/u);

  testRuntime.socket.connection?.({ qr: 'rotated-qr-payload' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await secondInstance.status(scope)).qrCode, 'rotated-qr-payload');
  await firstInstance.disconnect(scope, { revision: '2' });
});

test('returns QR scan state then closes the socket and releases its lease on expiry', async () => {
  const testRuntime = fixture('qr');
  const service = testRuntime.service(20, 10);
  const status = await service.startPairing(scope, { method: 'qr', revision: '1' });
  assert.equal(status.state, 'awaiting_scan');
  assert.equal(status.qrCode, 'bounded-qr-payload');
  await new Promise((resolve) => setTimeout(resolve, 35));
  assert.equal(testRuntime.socket.closed, 1);
  assert.equal(testRuntime.state().releases, 1);
  assert.equal((await service.status(scope)).state, 'disconnected');
});

test('persists credentials before enabling the channel and closes the pairing socket', async () => {
  const testRuntime = fixture('open');
  const service = testRuntime.service();
  const first = await service.startPairing(scope, { method: 'qr', revision: '1' });
  assert.equal(first.state, 'awaiting_scan');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await service.status(scope)).state, 'connected');
  assert.equal(testRuntime.socket.closed, 1);
});

test('a socket that opens before an artifact returns its connected channel identity', async () => {
  const runtime = fixture('silent');
  const host = execution();
  const service = runtime.service();
  const request = service.startPairing(scope, { method: 'qr', revision: '1' }, host.context);
  await new Promise((resolve) => setImmediate(resolve));
  runtime.socket.credentials?.({ registered: true });
  runtime.socket.connection?.({ connection: 'open' });
  const status = await request;
  assert.equal(status.state, 'connected');
  assert.equal(status.channelId, channel.id);
  assert.equal(status.qrCode, undefined);
  await host.tasks[0];
  assert.equal(runtime.socket.closed, 1);
  assert.equal(runtime.state().markConnectedCalls, 1);
});

test('serializes duplicate open events so a linked session is enabled exactly once', async () => {
  const testRuntime = fixture('double-open');
  const service = testRuntime.service();
  await service.startPairing(scope, { method: 'qr', revision: '1' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(testRuntime.state().markConnectedCalls, 1);
  assert.equal((await service.status(scope)).state, 'connected');
});

test('status is read-only when durable credentials cannot be opened', async () => {
  let clears = 0;
  const repository = {
    status: async () => ({
      channel, source: 'network', sourceNetworkId: '3', revision: '2',
      available: true, connected: true,
    }),
    clearAuthState: async () => { clears += 1; },
  } as unknown as WhatsAppBaileysStateRepositoryContract;
  const service = new WhatsAppBaileysAdminService(
    repository,
    {} as WhatsAppBaileysAdapter,
    new WhatsAppBaileysSocketCoordinator(),
    credentialVault,
    async () => { throw new WhatsAppBaileysStateUnavailableError(); },
  );

  await assert.rejects(service.status(scope), WhatsAppBaileysStateUnavailableError);
  assert.equal(clears, 0);
});

test('status fails closed without deleting a pairing attempt that cannot be decrypted', async () => {
  let clears = 0;
  const repository = {
    status: async () => ({
      channel, source: 'network', sourceNetworkId: '3', revision: '2',
      available: true, connected: false, pairingAttemptCiphertext: 'damaged',
    }),
    clearAuthState: async () => { clears += 1; },
  } as unknown as WhatsAppBaileysStateRepositoryContract;
  const service = new WhatsAppBaileysAdminService(
    repository,
    {} as WhatsAppBaileysAdapter,
    new WhatsAppBaileysSocketCoordinator(),
    credentialVault,
  );

  await assert.rejects(service.status(scope), WhatsAppBaileysStateUnavailableError);
  assert.equal(clears, 0);
});

test('cancels and cleans a silent pairing attempt when artifact wait expires', async () => {
  const testRuntime = fixture('silent');
  const service = testRuntime.service(100, 10);
  await assert.rejects(
    service.startPairing(scope, { method: 'qr', revision: '1' }),
    WhatsAppBaileysUnavailableError,
  );
  assert.equal(testRuntime.socket.closed, 1);
  assert.equal(testRuntime.state().releases, 1);
});

test('a timed-out queued request never prepares or mutates channel configuration later', async () => {
  const coordinator = new WhatsAppBaileysSocketCoordinator(1, 30);
  let release!: () => void;
  const occupied = coordinator.run('occupied', () => new Promise<void>((resolve) => { release = resolve; }));
  await new Promise((resolve) => setImmediate(resolve));
  let prepareCalls = 0;
  const repository = {
    preparePairing: async () => { prepareCalls += 1; return channel; },
  } as unknown as WhatsAppBaileysStateRepositoryContract;
  const service = new WhatsAppBaileysAdminService(
    repository,
    {} as WhatsAppBaileysAdapter,
    coordinator,
    credentialVault,
    async () => { throw new Error('auth must not load'); },
    { lifetimeMs: 100, artifactWaitMs: 10 },
  );
  await assert.rejects(
    service.startPairing(scope, { method: 'qr', revision: '1' }),
    WhatsAppBaileysUnavailableError,
  );
  assert.equal(prepareCalls, 0);
  release();
  await occupied;
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(prepareCalls, 0);
});

test('a persisted connected session takes the cross-process lease and logs out remotely before local removal', async () => {
  const events: string[] = [];
  const socket = new FakeSocket('silent');
  socket.waitUntilOpen = async () => { events.push('open'); };
  socket.logout = async () => { events.push('logout'); socket.logoutCalls += 1; };
  const repository = {
    status: async () => ({
      channel, source: 'network', sourceNetworkId: '3', revision: '2',
      available: true, connected: true,
    }),
    prepareDisconnect: async () => { events.push('lease'); return channel; },
    disconnect: async () => { events.push('local'); return '3'; },
    releaseLease: async () => undefined,
  } as unknown as WhatsAppBaileysStateRepositoryContract;
  const auth = {
    state: { creds: { registered: true }, keys: {} },
    updateCredentials: async () => undefined,
    flush: async () => undefined,
  } as unknown as WhatsAppBaileysAuthStore;
  const service = new WhatsAppBaileysAdminService(
    repository,
    { connect: async () => socket } as unknown as WhatsAppBaileysAdapter,
    new WhatsAppBaileysSocketCoordinator(),
    credentialVault,
    async () => auth,
  );
  const result = await service.disconnect(scope, { revision: '2' });
  assert.deepEqual(events, ['lease', 'open', 'logout', 'local']);
  assert.equal(result.remoteLogoutConfirmed, true);
  assert.equal(socket.closed, 1);
});

test('failed remote logout is reported while local credentials are still removed fail-safe', async () => {
  const socket = new FakeSocket('silent');
  socket.waitUntilOpen = async () => { throw new Error('offline'); };
  let localDisconnects = 0;
  const repository = {
    status: async () => ({
      channel, source: 'network', sourceNetworkId: '3', revision: '2',
      available: true, connected: true,
    }),
    prepareDisconnect: async () => channel,
    disconnect: async () => { localDisconnects += 1; return '3'; },
    releaseLease: async () => undefined,
  } as unknown as WhatsAppBaileysStateRepositoryContract;
  const auth = {
    state: { creds: { registered: true }, keys: {} },
    updateCredentials: async () => undefined,
    flush: async () => undefined,
  } as unknown as WhatsAppBaileysAuthStore;
  const service = new WhatsAppBaileysAdminService(
    repository,
    { connect: async () => socket } as unknown as WhatsAppBaileysAdapter,
    new WhatsAppBaileysSocketCoordinator(),
    credentialVault,
    async () => auth,
  );
  const result = await service.disconnect(scope, { revision: '2' });
  assert.equal(result.remoteLogoutConfirmed, false);
  assert.equal(localDisconnects, 1);
  assert.equal(socket.closed, 1);
});
