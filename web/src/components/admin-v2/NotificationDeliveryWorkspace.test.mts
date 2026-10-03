import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const workspaceURL = new URL('./NotificationDeliveryWorkspace.tsx', import.meta.url);
const dialogURL = new URL('./ManagedChannelConnectionDialog.tsx', import.meta.url);
const entryURL = new URL('./AdminEntry.tsx', import.meta.url);
const navigationURL = new URL('./adminNavigation.ts', import.meta.url);

async function sources() {
  return (await Promise.all([readFile(workspaceURL, 'utf8'), readFile(dialogURL, 'utf8')])).join('\n');
}

test('exposes generic notification delivery only at Platform and Network settings', async () => {
  const [entry, navigation] = await Promise.all([readFile(entryURL, 'utf8'), readFile(navigationURL, 'utf8')]);
  assert.match(navigation, /\/admin\/platform\/settings\/notifications/u);
  assert.match(navigation, /\/admin\/network\/settings\/notifications/u);
  assert.doesNotMatch(navigation, /\/admin\/settings\/notifications/u);
  assert.match(entry, /NotificationDeliveryWorkspace area="platform"/u);
  assert.match(entry, /NotificationDeliveryWorkspace area="network"/u);
});

test('renders mail, SMS, WhatsApp, and push with nearest-scope status and write-only credentials', async () => {
  const source = await sources();
  assert.match(source, /\['mail', 'sms', 'whatsapp', 'push'\]/u);
  assert.match(source, /Inherits Platform/u);
  assert.match(source, /This Network override blocks inherited delivery/u);
  assert.match(source, /credentialAction === 'replace' \? \{ credential \} : \{\}/u);
  assert.match(source, /credentialAction === 'clear' \? \{ credential: null \} : \{\}/u);
  assert.match(source, /Inherited credentials are not copied/u);
  assert.match(source, /timeout_ms/u);
  assert.match(source, /250/u);
  assert.match(source, /5000/u);
});

test('discovers managed connection providers from channel data without a Plugin import or driver branch', async () => {
  const source = await sources();
  assert.match(source, /channel\.connection_providers\.map/u);
  assert.match(source, /provider\.driver_key === channel\.driver_key/u);
  assert.match(source, /useManagedChannelConnection/u);
  assert.match(source, /useStartManagedChannelConnection/u);
  assert.match(source, /useDisconnectManagedChannelConnection/u);
  assert.match(source, /channelId: selectedConnection\.channelId/u);
  assert.match(source, /providerKey: selectedConnection\.providerKey/u);
  assert.doesNotMatch(source, /@platform\/whatsapp-baileys|whatsapp-baileys\.web|Baileys/u);
});

test('fetches connection state only while its dialog is open and polls only active attempts', async () => {
  const source = await sources();
  assert.match(source, /enabled: selectedConnection !== null/u);
  assert.match(source, /connection\.status !== 'connecting' && connection\.status !== 'awaiting_artifact'/u);
  assert.match(source, /Math\.min\(5_000, Math\.max\(1_000, connection\.poll_after_ms \?\? 2_000\)\)/u);
  assert.doesNotMatch(source, /setTimeout\([^)]*connected|mock.*connect|fake.*success/iu);
});

test('keeps QR and pairing material ephemeral while providing accessible recovery', async () => {
  const source = await sources();
  assert.match(source, /QRCodeSVG value=\{qr\}/u);
  assert.match(source, /artifact_kind: 'pairing_code', recipient: normalizedPhone/u);
  assert.match(source, /current code is no longer available in this browser/u);
  assert.match(source, /Copy was unavailable/u);
  assert.match(source, /min-h-11/u);
  assert.match(source, /provider\.admin_notice/u);
  assert.match(source, /independently published community provider/u);
  assert.match(source, /provider\?\.provider_key \?\? ''/u);
  assert.match(source, /provider\?\.artifact_kinds\.join\(','\) \?\? ''/u);
  assert.match(source, /provider\.artifact_kinds\.includes\(method\)/u);
  assert.match(source, /disabled=\{pending \|\| uncertainStart \|\| !channel \|\| !methodSupported\}/u);
});

test('never disconnects an inherited connection and gives safe failure guidance', async () => {
  const source = await sources();
  assert.match(source, /function ownsManagedConnection/u);
  assert.match(source, /connection\.inherited/u);
  assert.match(source, /connection\.revision === '0'/u);
  assert.match(source, /connection\?\.available && connection\.status === 'connected' && exactConnection/u);
  assert.match(source, /managed_connection_conflict/u);
  assert.match(source, /managed_connection_rate_limited/u);
  assert.match(source, /managed_connection_revision_conflict/u);
  assert.match(source, /finish secure connection storage setup/u);
  assert.doesNotMatch(source, /Activate this provider in Plugins before linking an account/u);
  assert.match(source, /remote_disconnect_confirmed/u);
});

test('pairing artifacts survive stale snapshots but clear on completion, replacement, failure, or expiry', async () => {
  const disposition = await loadDisposition();
  const artifact = { revision: '12', expiresAt: '2030-01-01T00:02:00.000Z', kind: 'qr', value: 'secret' };
  const base = { source: 'network', inherited: false, available: true, poll_after_ms: 2_000 };
  const now = Date.parse('2030-01-01T00:00:00.000Z');
  assert.equal(disposition(artifact, { ...base, revision: '11', status: 'connected' }, now), 'active');
  assert.equal(disposition(artifact, { ...base, revision: '12', status: 'awaiting_artifact', artifact_kind: 'qr' }, now), 'active');
  assert.equal(disposition(artifact, { ...base, revision: '12', status: 'connected' }, now), 'completed');
  assert.equal(disposition(artifact, { ...base, revision: '12', status: 'disconnected' }, now), 'failed');
  assert.equal(disposition(artifact, { ...base, revision: '13', status: 'awaiting_artifact', artifact_kind: 'qr' }, now), 'replaced');
  assert.equal(disposition(artifact, undefined, Date.parse(artifact.expiresAt)), 'expired');
});

type Disposition = (artifact: Record<string, unknown> | null, state: Record<string, unknown> | undefined, now?: number) => string;

async function loadDisposition(): Promise<Disposition> {
  const loaded = await loadDialog();
  assert.equal(typeof loaded.pairingArtifactDisposition, 'function');
  return loaded.pairingArtifactDisposition as Disposition;
}

test('start success clears artifact for a completed connection and retains only awaiting material', async () => {
  const writes = new Map<number, unknown>();
  let stateIndex = 0;
  let success!: (result: Record<string, unknown>) => void;
  const jsx = (type: unknown, props: Record<string, unknown>) => ({ type, props });
  const loaded = await loadDialog({
    react: {
      useEffect() {},
      useState(initial: unknown) {
        const index = stateIndex++;
        return [initial, (value: unknown) => writes.set(index, value)];
      },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
  });
  const render = loaded.ManagedChannelConnectionDialog as (props: Record<string, unknown>) => unknown;
  const tree = render({
    area: 'network', open: true,
    channel: { revision: '4', driver_key: 'provider.web', channel_type: 'whatsapp' },
    provider: { provider_key: 'provider.web', driver_key: 'provider.web', name: 'Provider', artifact_kinds: ['qr'] },
    connection: { status: 'disconnected', source: 'network', inherited: false, revision: '4', available: true },
    onStart(_input: unknown, callback: typeof success) { success = callback; },
  });
  const visit = (node: unknown): (() => void) | undefined => {
    if (Array.isArray(node)) return node.map(visit).find(Boolean);
    if (!node || typeof node !== 'object' || !('props' in node)) return undefined;
    const props = (node as { props: Record<string, unknown> }).props;
    if (props.children === 'Show QR code') return props.onClick as () => void;
    return visit(props.children);
  };
  const start = visit(tree);
  assert.equal(typeof start, 'function');
  start!();
  success(new Proxy({ status: 'connected' }, { get(target, key) {
    if (key !== 'status') throw new Error('connected result has no artifact fields');
    return target.status;
  } }));
  assert.equal(writes.get(3), null);
  success({ status: 'awaiting_artifact', revision: '5', expires_at: '2030-01-01T00:02:00.000Z', artifact: { kind: 'qr', value: 'short-lived' } });
  assert.deepEqual(JSON.parse(JSON.stringify(writes.get(3))), { revision: '5', expiresAt: '2030-01-01T00:02:00.000Z', kind: 'qr', value: 'short-lived' });
});

async function loadDialog(dependencies: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const compiled = ts.transpileModule(await readFile(dialogURL, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = { exports: {} as Record<string, unknown> };
  const inertFunction = function inertDependency() {};
  const inert: unknown = new Proxy(inertFunction, { get: () => inert, apply: () => inert });
  const wrapper = vm.runInNewContext(
    `(function (require, module, exports) { ${compiled}\n})`,
    Object.create(null),
  ) as (require: (name: string) => unknown, module: { exports: Record<string, unknown> }, exports: Record<string, unknown>) => void;
  wrapper((name) => dependencies[name] ?? inert, loaded, loaded.exports);
  return loaded.exports;
}
