'use client';

import {
  ApiError,
  type ChannelConfiguration,
  type ManagedChannelConnectionStartResult,
  type ManagedChannelConnectionProvider,
  type ManagedChannelConnectionState,
  type StartManagedChannelConnectionInput,
} from '@platform/api-client';
import {
  AdminFormControl,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorState,
} from '@platform/ui';
import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { text } from '@/lib/text';
import { managedConnectionFields } from './settingsFieldDefinitions';

export type NotificationArea = 'platform' | 'network';
type PairingArtifactKind = StartManagedChannelConnectionInput['artifact_kind'];
type PairingArtifact = {
  revision: string;
  expiresAt: string;
  kind: PairingArtifactKind;
  value: string;
};
export type PairingArtifactDisposition = 'active' | 'completed' | 'expired' | 'failed' | 'replaced';

export function ManagedChannelConnectionDialog({
  area,
  open,
  channel,
  provider,
  connection,
  loading,
  refreshing,
  queryError,
  startError,
  startPending,
  recoverError,
  recoverPending,
  disconnectError,
  disconnectPending,
  onRetry,
  onStart,
  onRecover,
  onDisconnect,
  onClose,
  pluginsHref,
}: {
  area: NotificationArea;
  open: boolean;
  channel: ChannelConfiguration | undefined;
  provider: ManagedChannelConnectionProvider | undefined;
  connection: ManagedChannelConnectionState | undefined;
  loading: boolean;
  refreshing: boolean;
  queryError: ApiError | null;
  startError: ApiError | null;
  startPending: boolean;
  recoverError: ApiError | null;
  recoverPending: boolean;
  disconnectError: ApiError | null;
  disconnectPending: boolean;
  onRetry: () => void;
  onStart: (input: StartManagedChannelConnectionInput, onSuccess: (result: ManagedChannelConnectionStartResult) => void) => void;
  onRecover: (onSuccess: (result: ManagedChannelConnectionStartResult) => void) => void;
  onDisconnect: (revision: string) => void;
  onClose: () => void;
  pluginsHref: string;
}) {
  const initialKind = provider?.artifact_kinds[0] ?? 'qr';
  const providerKey = provider?.provider_key ?? '';
  const artifactKindsKey = provider?.artifact_kinds.join(',') ?? '';
  const [method, setMethod] = useState<PairingArtifactKind>(initialKind);
  const [phone, setPhone] = useState('');
  const [localError, setLocalError] = useState('');
  const [artifact, setArtifact] = useState<PairingArtifact | null>(null);
  const [attemptEnd, setAttemptEnd] = useState<'expired' | 'invalidated' | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const [now, setNow] = useState<number | undefined>();
  const pending = startPending || recoverPending || disconnectPending;
  const methodSupported = provider?.artifact_kinds.includes(method) ?? false;
  const exactConnection = ownsManagedConnection(area, connection);
  const inheritedConnected = area === 'network' && connection?.status === 'connected' && !exactConnection;

  useEffect(() => {
    setMethod(initialKind);
    setPhone('');
    setLocalError('');
    setArtifact(null);
    setAttemptEnd(null);
    setConfirmDisconnect(false);
    setCopyStatus('');
  }, [artifactKindsKey, initialKind, open, providerKey]);

  useEffect(() => {
    if (!artifact) return;
    setNow(Date.now());
    const expiresIn = new Date(artifact.expiresAt).valueOf() - Date.now();
    if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
      setArtifact(null);
      setAttemptEnd('expired');
      return;
    }
    const timeout = window.setTimeout(() => {
      setArtifact(null);
      setAttemptEnd('expired');
    }, Math.min(expiresIn, 2_147_483_647));
    return () => window.clearTimeout(timeout);
  }, [artifact]);

  useEffect(() => {
    if (!artifact) return;
    const disposition = pairingArtifactDisposition(artifact, connection);
    if (disposition === 'active') return;
    setArtifact(null);
    setAttemptEnd(disposition === 'expired'
      ? 'expired'
      : disposition === 'failed' || disposition === 'replaced' ? 'invalidated' : null);
  }, [artifact, connection]);

  if (!open) return null;

  function acceptResult(started: ManagedChannelConnectionStartResult) {
    setAttemptEnd(null);
    setPhone('');
    if (started.status === 'connected') {
      setArtifact(null);
      return;
    }
    setArtifact({ revision: started.revision, expiresAt: started.expires_at,
      kind: started.artifact.kind, value: started.artifact.value });
  }

  function startPairing() {
    if (!channel || !provider) return;
    setLocalError('');
    setCopyStatus('');
    if (!provider.artifact_kinds.includes(method)) {
      setLocalError('Choose one of the linking methods available for this provider.');
      return;
    }
    const normalizedPhone = phone.replace(/[\s()-]/g, '');
    if (method === 'pairing_code' && !/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
      setLocalError('Enter a complete phone number with country code, such as +8801712345678.');
      return;
    }
    onStart(
      method === 'qr'
        ? { artifact_kind: 'qr', revision: channel.revision }
        : { artifact_kind: 'pairing_code', recipient: normalizedPhone, revision: channel.revision },
      acceptResult,
    );
  }

  async function copyPairingCode() {
    if (!artifact || artifact.kind !== 'pairing_code') return;
    try {
      await navigator.clipboard.writeText(artifact.value);
      setCopyStatus('Pairing code copied.');
    } catch {
      setCopyStatus('Copy was unavailable. Select the code and copy it manually.');
    }
  }

  const state = connection?.status ?? 'disconnected';
  const artifactMatches = artifact !== null && (
    now === undefined || pairingArtifactDisposition(artifact, connection, now) === 'active'
  );
  const effectiveState = artifactMatches
    ? 'awaiting_artifact'
    : state;
  const visibleQr = artifactMatches && artifact?.kind === 'qr' ? artifact.value : undefined;
  const visiblePairingCode = artifactMatches && artifact?.kind === 'pairing_code' ? artifact.value : undefined;
  const expiredAttempt = state === 'disconnected' && attemptEnd === 'expired';
  const invalidatedAttempt = state === 'disconnected' && attemptEnd === 'invalidated';
  const mutationError = startError ? managedConnectionMutationError(startError, 'start') : '';
  const uncertainStart = Boolean(startError && (startError.status === 0 || startError.status >= 500));
  const recoveryAvailable = !artifactMatches && (uncertainStart || state === 'connecting'
    || state === 'awaiting_artifact' || Boolean(queryError && (queryError.status === 0 || queryError.status >= 500)));

  return (
    <Dialog open onOpenChange={(nextOpen) => !nextOpen && !pending && onClose()}>
      <DialogContent className="max-w-[560px]" closeDisabled={pending}>
        <DialogHeader>
          <DialogTitle>{confirmDisconnect ? `Disconnect ${provider?.name ?? 'provider'}?` : inheritedConnected ? `Link a Network ${provider?.name ?? 'provider'} account` : `Link ${provider?.name ?? 'provider'}`}</DialogTitle>
          <DialogDescription>
            {confirmDisconnect
              ? `This stops ${channelLabel(channel)} delivery for ${area === 'platform' ? 'the Platform default' : 'this Network'} until another account is linked.`
              : inheritedConnected
                ? `This Network currently uses an inherited ${provider?.name ?? 'provider'} connection. Linking creates an exact Network override without changing its parent.`
                : area === 'platform'
                ? `Link one ${provider?.name ?? 'provider'} account as the Platform default for Networks that inherit it.`
                : `Link one ${provider?.name ?? 'provider'} account for this Network only.`}
          </DialogDescription>
        </DialogHeader>

        {confirmDisconnect && connection && exactConnection ? (
          <>
            <DialogBody>
              {disconnectError && <Notice tone="error">{managedConnectionMutationError(disconnectError, 'disconnect')}</Notice>}
              <p className="text-sm leading-6 text-[var(--text-secondary)]">
                The encrypted linked-device session will be removed. Messages already queued for this connection will not be sent; reissue them after linking a provider again if they are still needed.
              </p>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={disconnectPending} onClick={() => setConfirmDisconnect(false)}>Keep connected</Button>
              <Button type="button" variant="destructive" disabled={disconnectPending} onClick={() => onDisconnect(connection.revision)}>
                {disconnectPending ? 'Disconnecting…' : `Disconnect ${provider?.name ?? 'provider'}`}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogBody className="max-h-[70vh]">
              {recoverError && <Notice tone="error">{managedConnectionMutationError(recoverError, 'recover')}</Notice>}
              {loading && !connection ? (
                <div className="space-y-3" aria-label="Loading provider connection" aria-busy="true">
                  <div className="h-5 w-36 animate-pulse rounded-[var(--site-control-radius)] bg-[var(--surface-2)]" />
                  <div className="h-24 animate-pulse rounded-[var(--site-card-radius)] bg-[var(--surface-2)]" />
                </div>
              ) : queryError && !connection ? (
                <ErrorState title={isConnectionError(queryError) ? 'Connection unavailable' : 'Provider connection unavailable'} onRetry={onRetry} />
              ) : !channel || !provider || !connection ? (
                <ErrorState title="Provider connection unavailable" onRetry={onRetry} />
              ) : (
                <div aria-live="polite" aria-busy={pending || refreshing}>
                  {queryError && (
                    <Notice tone="warning">
                      Showing the last connection state because refresh failed.
                      <button className="ml-2 min-h-11 font-semibold underline" type="button" onClick={onRetry}>Retry</button>
                    </Notice>
                  )}
                  {mutationError && <Notice tone="error">{mutationError}</Notice>}
                  {localError && <Notice tone="error">{localError}</Notice>}

                  {!connection.available ? (
                    <ProviderUnavailable provider={provider} pluginsHref={pluginsHref} />
                  ) : effectiveState === 'connected' ? (
                    <div className="space-y-4">
                      <ConnectedProvider provider={provider} channel={channel} inherited={inheritedConnected} />
                      {inheritedConnected && (
                        <PairingChoice method={method} phone={phone} provider={provider} disabled={pending} onMethodChange={setMethod} onPhoneChange={setPhone} area={area} channel={channel} />
                      )}
                    </div>
                  ) : effectiveState === 'connecting' ? (
                    <PairingProgress title="Preparing a secure connection…" description="Keep this window open. A QR code or pairing code will appear shortly." />
                  ) : effectiveState === 'awaiting_artifact' && visibleQr ? (
                    <QrPairing providerName={provider.name} qr={visibleQr} expiresAt={artifact?.expiresAt ?? connection.expires_at} />
                  ) : effectiveState === 'awaiting_artifact' && visiblePairingCode ? (
                    <PairingCode
                      providerName={provider.name}
                      code={visiblePairingCode}
                      expiresAt={artifact?.expiresAt ?? connection.expires_at}
                      copyStatus={copyStatus}
                      onCopy={copyPairingCode}
                    />
                  ) : effectiveState === 'awaiting_artifact' ? (
                    <PairingRecovery message="The current code is no longer available in this browser. Recover the active attempt to continue linking." />
                  ) : expiredAttempt ? (
                    <PairingRecovery message="The connection code expired before the provider was linked. Generate a new code to try again." />
                  ) : invalidatedAttempt ? (
                    <PairingRecovery message="The connection attempt ended before the provider was linked. Generate a new code to try again." />
                  ) : (
                    <PairingChoice method={method} phone={phone} provider={provider} disabled={pending} onMethodChange={setMethod} onPhoneChange={setPhone} area={area} channel={channel} />
                  )}
                </div>
              )}
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Close</Button>
              {recoveryAvailable && channel && provider && (
                <Button type="button" disabled={pending} onClick={() => onRecover(acceptResult)}>
                  {recoverPending ? 'Recovering…' : 'Recover connection'}
                </Button>
              )}
              {connection?.available && connection.status === 'connected' && exactConnection ? (
                <Button type="button" variant="destructive" disabled={pending} onClick={() => setConfirmDisconnect(true)}>Disconnect</Button>
              ) : connection?.available && inheritedConnected && !artifactMatches ? (
                <Button type="button" disabled={pending || uncertainStart || !channel || !methodSupported} onClick={startPairing}>
                  {startPending ? 'Preparing…' : method === 'qr' ? 'Show Network QR code' : 'Get Network pairing code'}
                </Button>
              ) : connection?.available && !artifactMatches && canStartPairing(connection.status) ? (
                <Button type="button" disabled={pending || uncertainStart || !channel || !methodSupported} onClick={startPairing}>
                  {startPending ? 'Preparing…' : method === 'qr' ? 'Show QR code' : 'Get pairing code'}
                </Button>
              ) : null}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function pairingArtifactDisposition(
  artifact: PairingArtifact | null,
  connection: ManagedChannelConnectionState | undefined,
  now = Date.now(),
): PairingArtifactDisposition {
  if (!artifact) return 'failed';
  const expiresAt = new Date(artifact.expiresAt).valueOf();
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return 'expired';
  if (!connection) return 'active';

  const revisionOrder = compareCanonicalRevision(connection.revision, artifact.revision);
  // Query invalidation retains the pre-pairing session while the first poll is
  // in flight. Its lower revision cannot invalidate newly returned material.
  if (revisionOrder < 0) return 'active';
  if (revisionOrder > 0) return connection.status === 'connected' ? 'completed' : 'replaced';
  if (!connection.available || connection.status === 'disconnected') return 'failed';
  if (connection.status === 'connected') return 'completed';
  return connection.artifact_kind === artifact.kind ? 'active' : 'replaced';
}

function compareCanonicalRevision(left: string, right: string): number {
  if (left.length !== right.length) return left.length < right.length ? -1 : 1;
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function PairingChoice({ method, phone, provider, disabled, onMethodChange, onPhoneChange, area, channel }: {
  method: PairingArtifactKind;
  phone: string;
  provider: ManagedChannelConnectionProvider;
  disabled: boolean;
  onMethodChange: (method: PairingArtifactKind) => void;
  onPhoneChange: (phone: string) => void;
  area: NotificationArea;
  channel: ChannelConfiguration;
}) {
  const replacingProvider = channel.driver_key !== provider.driver_key
    || Boolean(channel.endpoint_url)
    || channel.credential_configured;
  const createsNetworkOverride = area === 'network' && channel.revision === '0';
  return (
    <div className="space-y-4">
      {provider.community && (
        <div className="border-l-4 border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-2 text-xs leading-5 text-[var(--warning)]">
          {provider.admin_notice ?? 'This independently published community provider is not endorsed by Platform. Review its publisher and terms before connecting it.'}
        </div>
      )}
      {createsNetworkOverride && (
        <div className="border-l-4 border-[var(--accent)] bg-[var(--surface-2)] px-3 py-2 text-xs leading-5 text-[var(--text-primary)]">
          Linking creates a {channelLabel(channel)} override for this Network. Its inherited connection remains unchanged for other Networks.
        </div>
      )}
      {replacingProvider && (
        <div className="border-l-4 border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-2 text-xs leading-5 text-[var(--warning)]">
          Linking an account replaces the current {channelLabel(channel)} provider settings at this {area === 'platform' ? 'Platform' : 'Network'} scope. The old endpoint and credential will be removed.
        </div>
      )}
      <AdminFormControl
        disabled={disabled}
        field={managedConnectionFields.method}
        options={[
          ...(provider.artifact_kinds.includes('qr') ? [{ label: 'Scan QR code', value: 'qr' }] : []),
          ...(provider.artifact_kinds.includes('pairing_code') ? [{ label: 'Use pairing code', value: 'pairing_code' }] : []),
        ]}
        value={method}
        onChange={(nextMethod) => onMethodChange(text(nextMethod) as PairingArtifactKind)}
      />
      {method === 'pairing_code' && (
        <AdminFormControl
          disabled={disabled}
          field={managedConnectionFields.phone}
          value={phone}
          onChange={(nextPhone) => onPhoneChange(text(nextPhone))}
        />
      )}
      <p className="text-xs leading-5 text-[var(--text-secondary)]">
        Follow the linking steps in {provider.name}. Keep the account device online while linking.
      </p>
    </div>
  );
}

function ProviderUnavailable({ provider, pluginsHref }: { provider: ManagedChannelConnectionProvider; pluginsHref: string }) {
  return (
    <div className="border-l-4 border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-3 text-sm leading-6 text-[var(--warning)]">
      <p>{provider.name} is not ready. Confirm the Plugin is active, then ask the service operator to finish secure connection storage setup.</p>
      <Button asChild className="mt-3 min-h-11">
        <a href={pluginsHref}>Open Plugins</a>
      </Button>
    </div>
  );
}

function PairingProgress({ title, description }: { title: string; description: string }) {
  return (
    <div className="border border-[var(--border)] bg-[var(--surface-2)] p-4" role="status">
      <p className="text-sm font-semibold text-[var(--text-primary)]">{title}</p>
      <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{description}</p>
    </div>
  );
}


function QrPairing({ providerName, qr, expiresAt }: { providerName: string; qr: string; expiresAt?: string }) {
  return (
    <div className="text-center">
      <div className="mx-auto grid w-fit max-w-full place-items-center border border-[var(--border-strong)] bg-[var(--surface)] p-3" role="img" aria-label={`${providerName} linking QR code`}>
        <QRCodeSVG value={qr} size={216} level="M" marginSize={1} className="h-auto max-w-full" />
      </div>
      <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-[var(--text-primary)]">Open the linked-device or connection screen in {providerName}, then scan this code.</p>
      <ExpiryHint expiresAt={expiresAt} />
    </div>
  );
}

function PairingCode({ providerName, code, expiresAt, copyStatus, onCopy }: { providerName: string; code: string; expiresAt?: string; copyStatus: string; onCopy: () => void }) {
  return (
    <div className="text-center">
      <p className="text-sm leading-6 text-[var(--text-primary)]">Open the phone-number linking screen in {providerName}, then enter:</p>
      <output className="mx-auto mt-3 block w-fit select-all rounded-[var(--site-control-radius)] border border-[var(--border-strong)] bg-[var(--surface-2)] px-4 py-3 font-mono text-2xl font-semibold tracking-[0.18em] text-[var(--text-primary)]" aria-label={`${providerName} pairing code`}>
        {formatPairingCode(code)}
      </output>
      <Button type="button" variant="outline" className="mt-3 min-h-11" onClick={onCopy}>Copy code</Button>
      <p className="mt-2 min-h-5 text-xs text-[var(--text-secondary)]" role="status">{copyStatus}</p>
      <ExpiryHint expiresAt={expiresAt} />
    </div>
  );
}

function ExpiryHint({ expiresAt }: { expiresAt?: string }) {
  return <p className="mt-2 text-xs leading-5 text-[var(--text-secondary)]">{expiresAt ? `This code expires ${formatRelativeExpiry(expiresAt)}.` : 'This code expires shortly.'}</p>;
}

function PairingRecovery({ message }: { message: string }) {
  return <div className="border-l-4 border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-3 text-sm leading-6 text-[var(--warning)]" role="status">{message}</div>;
}

function ConnectedProvider({ provider, channel, inherited = false }: { provider: ManagedChannelConnectionProvider; channel: ChannelConfiguration; inherited?: boolean }) {
  return (
    <div className="border border-[var(--success-border)] bg-[var(--success-surface)] p-4">
      <p className="text-sm font-semibold text-[var(--success)]">{provider.name} is connected</p>
      <p className="mt-2 text-xs leading-5 text-[var(--success)]">
        {inherited
          ? 'This Network uses its parent connection. Linking a Network account creates an exact override.'
          : `New ${channelLabel(channel)} notifications can use this linked device while the channel is enabled.`}
      </p>
    </div>
  );
}

function canStartPairing(state: ManagedChannelConnectionState['status']): boolean {
  return state === 'disconnected';
}

export function ownsManagedConnection(area: NotificationArea, connection: ManagedChannelConnectionState | undefined): boolean {
  if (!connection || connection.inherited || connection.revision === '0') return false;
  return area === 'platform' ? connection.source === 'platform' : connection.source === 'network';
}

function managedConnectionMutationError(error: ApiError, action: 'start' | 'disconnect' | 'recover'): string {
  if (action === 'start' && error.status >= 500) return 'The linking result is unknown. Recover the current attempt before starting again.';
  if (error.code === 'managed_connection_conflict') {
    return 'Another linking attempt is active. Wait for it to finish or expire before trying again.';
  }
  if (error.code === 'managed_connection_rate_limited' || error.status === 429) {
    return 'Wait a moment before generating another connection code.';
  }
  if (error.code === 'managed_connection_unavailable') {
    if (action === 'recover') return 'No current attempt could be recovered. Refresh the connection state. If linking has ended, close this window and start again.';
    return 'This provider is not ready. Confirm its Plugin is active, then ask the service operator to finish secure connection storage setup.';
  }
  if (error.code === 'managed_connection_revision_conflict') {
    return 'Connection settings changed elsewhere. Close this window, review the latest state, and try again.';
  }
  if ([401, 403].includes(error.status)) return 'You no longer have permission to manage this connection.';
  if (error.status === 0 || error.code === 'request_timeout' || error.code === 'network_unavailable') {
    return action === 'disconnect'
      ? 'The disconnect result is unknown. Refresh the connection state before trying again.'
      : 'Linking may still be active. Check your connection and recover the current attempt before starting again.';
  }
  if (error.code === 'managed_connection_invalid_request') {
    return 'Check the phone number and pairing method, then try again.';
  }
  return action === 'start'
    ? 'The provider could not start linking. Please try again.'
    : 'The provider could not be disconnected. Please try again.';
}

function channelLabel(channel: ChannelConfiguration | undefined): string {
  if (!channel) return 'notification';
  return channel.channel_type === 'mail' ? 'mail' : channel.channel_type.toUpperCase();
}

function formatRelativeExpiry(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return 'shortly';
  return `at ${new Intl.DateTimeFormat('en', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  }).format(date)}`;
}

function formatPairingCode(code: string): string {
  return code.replace(/[^A-Z0-9]/gi, '').match(/.{1,4}/g)?.join(' ') ?? code;
}

function isConnectionError(error: Error): boolean {
  return error instanceof ApiError && (error.status === 0 || error.code === 'request_timeout');
}

function Notice({ tone, children }: { tone: 'warning' | 'error'; children: React.ReactNode }) {
  const classes = tone === 'warning'
    ? 'border-[var(--warning-border)] bg-[var(--warning-surface)] text-[var(--warning)]'
    : 'border-[var(--danger-border)] bg-[var(--danger-surface)] text-[var(--danger)]';
  return <div className={`mb-4 border-l-4 px-3 py-2 text-[13px] leading-5 ${classes}`} role={tone === 'error' ? 'alert' : 'status'}>{children}</div>;
}
