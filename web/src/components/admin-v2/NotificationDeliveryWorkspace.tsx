'use client';

import {
  ApiError,
  type ChannelConfiguration,
  type ManagedChannelConnectionProvider,
  type ManagedChannelConnectionState,
  type NotificationTransport,
  type ReplaceChannelConfigurationInput,
  useDeleteNetworkChannel,
  useDisconnectManagedChannelConnection,
  useManagedChannelConnection,
  useNetworkChannels,
  usePlatformChannels,
  useStartManagedChannelConnection,
  useUpdateNetworkChannel,
  useUpdatePlatformChannel,
} from '@alumnicommons/api-client';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorState,
  Input,
  PermissionState,
} from '@alumnicommons/ui';
import { useState } from 'react';
import { useSiteHref } from '@/components/SitePathProvider';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import {
  ManagedChannelConnectionDialog,
  type NotificationArea,
} from './ManagedChannelConnectionDialog';
import { useUnsavedChanges } from './useUnsavedChanges';

type CredentialAction = 'preserve' | 'replace' | 'clear';

type SelectedConnection = {
  channelType: NotificationTransport;
  channelId: string;
  providerKey: string;
};

type ChannelDraft = {
  status: ChannelConfiguration['status'];
  senderIdentity: string;
  endpointURL: string;
  timeoutMs: string;
  credentialAction: CredentialAction;
  credential: string;
  revision: string;
};

const channelTypes: readonly NotificationTransport[] = ['mail', 'sms', 'whatsapp'];

const channelLabels: Record<NotificationTransport, string> = {
  mail: 'Mail',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
};

export function NotificationDeliveryWorkspace({ area }: { area: NotificationArea }) {
  const siteHref = useSiteHref();
  const platformQuery = usePlatformChannels({ enabled: area === 'platform', retry: false });
  const networkQuery = useNetworkChannels({ enabled: area === 'network', retry: false });
  const platformUpdate = useUpdatePlatformChannel();
  const networkUpdate = useUpdateNetworkChannel();
  const deleteNetwork = useDeleteNetworkChannel();
  const [editingType, setEditingType] = useState<NotificationTransport | null>(null);
  const [draft, setDraft] = useState<ChannelDraft | null>(null);
  const [reverting, setReverting] = useState<ChannelConfiguration | null>(null);
  const [selectedConnection, setSelectedConnection] = useState<SelectedConnection | null>(null);
  const [notice, setNotice] = useState('');

  const query = area === 'platform' ? platformQuery : networkQuery;
  const update = area === 'platform' ? platformUpdate : networkUpdate;
  const connectionIdentity = {
    channelId: selectedConnection?.channelId ?? '0',
    providerKey: selectedConnection?.providerKey ?? 'unavailable.provider',
  };
  const connectionQuery = useManagedChannelConnection(area, connectionIdentity, {
    enabled: selectedConnection !== null,
    retry: false,
    refetchInterval: (query) => managedConnectionPollInterval(query.state.data),
  });
  const startConnection = useStartManagedChannelConnection(area);
  const disconnectConnection = useDisconnectManagedChannelConnection(area);
  const channels = query.data ?? [];
  const selectedChannel = selectedConnection
    ? channels.find((channel) => channel.channel_type === selectedConnection.channelType)
    : undefined;
  const selectedProvider = selectedChannel?.connection_providers.find(
    (provider) => provider.provider_key === selectedConnection?.providerKey,
  );
  const editingChannel = editingType
    ? channels.find((channel) => channel.channel_type === editingType)
    : undefined;
  const dirty = Boolean(draft && editingChannel && !sameDraft(draft, editingChannel));
  const pending = update.isPending || deleteNetwork.isPending;

  useUnsavedChanges(dirty && !pending, 'Discard your unsaved notification delivery changes?');

  function openEditor(channel: ChannelConfiguration) {
    platformUpdate.reset();
    networkUpdate.reset();
    deleteNetwork.reset();
    setNotice('');
    setEditingType(channel.channel_type);
    setDraft(channelDraft(channel));
  }

  function closeEditor() {
    if (pending) return;
    setEditingType(null);
    setDraft(null);
    platformUpdate.reset();
    networkUpdate.reset();
  }

  function saveChannel(input: ReplaceChannelConfigurationInput) {
    if (!editingType) return;
    update.mutate({ channelType: editingType, input }, {
      onSuccess: (saved) => {
        setNotice(`${channelLabels[saved.channel_type]} delivery settings saved.`);
        setEditingType(null);
        setDraft(null);
      },
      onError: (error) => {
        if (error.status === 409) void query.refetch();
      },
    });
  }

  function confirmRevert() {
    if (!reverting || reverting.source !== 'network') return;
    deleteNetwork.mutate({ channelType: reverting.channel_type, revision: reverting.revision }, {
      onSuccess: (saved) => {
        setNotice(`${channelLabels[saved.channel_type]} now uses its inherited configuration.`);
        setReverting(null);
      },
      onError: (error) => {
        if (error.status === 409) void query.refetch();
      },
    });
  }

  const permissionDenied = query.error instanceof ApiError && [401, 403].includes(query.error.status);
  const complete = hasCompleteChannelSet(channels);

  return (
    <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
      <AdminScreenMeta help={area === 'platform'
        ? 'Platform notification delivery is the default for every Network. Credentials are write-only and are never displayed after saving.'
        : 'The current Network inherits each channel from its nearest configured parent Network or the Platform until an exact override is saved. A disabled override blocks inherited delivery.'}
      />
      <AdminPageHeader title="Notification delivery" />
      <p className="mb-4 max-w-3xl text-[13px] leading-5 text-[var(--text-secondary)]">
        {area === 'platform'
          ? 'Configure the default delivery path for mail, SMS, and WhatsApp. Networks can replace or explicitly disable each default.'
          : 'Review effective delivery and create an override only when this Network needs different settings from its parent.'}
      </p>

      {notice && <Notice tone="success">{notice}</Notice>}
      {query.error && query.data && !permissionDenied && (
        <Notice tone="warning">
          Showing the last loaded settings because the latest refresh failed. Check your connection before saving.
          <button className="ml-2 min-h-11 font-semibold underline" type="button" onClick={() => query.refetch()}>Retry refresh</button>
        </Notice>
      )}

      {permissionDenied ? (
        <PermissionState
          title="Notification delivery settings are restricted"
          description={`Your account cannot manage ${area === 'platform' ? 'Platform' : 'Network'} notification delivery.`}
        />
      ) : query.error && !query.data ? (
        <ErrorState
          title={isConnectionError(query.error) ? 'Connection unavailable' : 'Notification delivery unavailable'}
          onRetry={() => query.refetch()}
        />
      ) : query.isLoading ? (
        <ChannelLoadingState />
      ) : !complete ? (
        <ErrorState title="Notification delivery configuration is incomplete" onRetry={() => query.refetch()} />
      ) : (
        <div className="grid max-w-6xl gap-3 xl:grid-cols-3" aria-busy={query.isFetching || pending}>
          {channelTypes.map((channelType) => {
            const channel = channels.find((candidate) => candidate.channel_type === channelType)!;
            return (
              <ChannelCard
                key={channelType}
                area={area}
                channel={channel}
                disabled={pending}
                onEdit={() => openEditor(channel)}
                onManageConnection={(provider) => {
                  startConnection.reset();
                  disconnectConnection.reset();
                  setNotice('');
                  setSelectedConnection({
                    channelType: channel.channel_type,
                    channelId: channel.channel_id,
                    providerKey: provider.provider_key,
                  });
                }}
                onRevert={() => {
                  deleteNetwork.reset();
                  setNotice('');
                  setReverting(channel);
                }}
              />
            );
          })}
        </div>
      )}

      <ChannelEditor
        key={editingType ?? 'closed'}
        area={area}
        channel={editingChannel}
        draft={draft}
        error={update.error}
        pending={update.isPending}
        dirty={dirty}
        onChange={(next) => {
          update.reset();
          setDraft(next);
        }}
        onClose={closeEditor}
        onSave={saveChannel}
      />

      <RevertDialog
        channel={reverting}
        error={deleteNetwork.error}
        pending={deleteNetwork.isPending}
        onClose={() => {
          if (deleteNetwork.isPending) return;
          setReverting(null);
          deleteNetwork.reset();
        }}
        onConfirm={confirmRevert}
      />

      <ManagedChannelConnectionDialog
        area={area}
        open={selectedConnection !== null}
        channel={selectedChannel}
        provider={selectedProvider}
        connection={connectionQuery.data}
        loading={connectionQuery.isLoading}
        refreshing={connectionQuery.isFetching}
        queryError={connectionQuery.error}
        startError={startConnection.error}
        startPending={startConnection.isPending}
        disconnectError={disconnectConnection.error}
        disconnectPending={disconnectConnection.isPending}
        onRetry={() => connectionQuery.refetch()}
        onStart={(input, onSuccess) => selectedConnection && startConnection.mutate({
          channelId: selectedConnection.channelId,
          providerKey: selectedConnection.providerKey,
          input,
        }, {
          onSuccess: (started) => {
            setSelectedConnection((current) => current && ({ ...current, channelId: started.channel_id }));
            onSuccess(started);
          },
        })}
        onDisconnect={(revision) => selectedConnection && disconnectConnection.mutate({
          channelId: selectedConnection.channelId,
          providerKey: selectedConnection.providerKey,
          revision,
        }, {
          onSuccess: (disconnected) => {
            setSelectedConnection(null);
            setNotice(disconnected.remote_disconnect_confirmed
              ? `${selectedProvider?.name ?? 'Provider'} disconnected. Delivery remains disabled until it is linked again.`
              : `${selectedProvider?.name ?? 'Provider'} delivery is disabled and local credentials were removed. Remove AlumniCommons from the provider account if it is still listed.`);
          },
        })}
        onClose={() => {
          if (startConnection.isPending || disconnectConnection.isPending) return;
          setSelectedConnection(null);
          startConnection.reset();
          disconnectConnection.reset();
        }}
        packagesHref={siteHref(area === 'platform' ? '/admin/platform/packages' : '/admin/network/packages')}
      />
    </main>
  );
}

function ChannelCard({ area, channel, disabled, onEdit, onManageConnection, onRevert }: {
  area: NotificationArea;
  channel: ChannelConfiguration;
  disabled: boolean;
  onEdit: () => void;
  onManageConnection: (provider: ManagedChannelConnectionProvider) => void;
  onRevert: () => void;
}) {
  const inherited = area === 'network' && channel.revision === '0';
  const inheritedFromParent = area === 'network'
    && channel.source === 'network'
    && channel.revision === '0';
  const blocked = area === 'network' && channel.source === 'network'
    && channel.revision !== '0' && channel.status === 'disabled';
  const activeManagedProvider = channel.connection_providers.find(
    (provider) => provider.driver_key === channel.driver_key,
  );
  return (
    <section className="flex h-full flex-col border border-[var(--border-strong)] bg-white p-4 shadow-sm" aria-labelledby={`${channel.channel_type}-channel-title`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]" id={`${channel.channel_type}-channel-title`}>
            {channelLabels[channel.channel_type]}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {inheritedFromParent
              ? `Inherits ${channel.source_network_name ?? 'parent Network'}`
              : inherited
                ? 'Inherits Platform'
                : area === 'platform' ? 'Platform default' : 'Network override'}
          </p>
        </div>
        <ReadinessBadge channel={channel} />
      </div>

      {blocked && (
        <p className="mt-3 border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-950">
          This Network override blocks inherited delivery.
        </p>
      )}

      <dl className="mt-4 grid gap-3 text-xs">
        {activeManagedProvider && (
          <ChannelFact
            label="Managed provider"
            value={activeManagedProvider.name}
          />
        )}
        {activeManagedProvider ? (
          <ChannelFact label="Delivery path" value="Linked provider account" />
        ) : (
          <>
            <ChannelFact label="Endpoint" value={channel.endpoint_url || 'Not set'} breakAll />
            <ChannelFact label="Sender" value={channel.sender_identity || 'Not set'} />
            <div className="grid grid-cols-2 gap-3">
              <ChannelFact label="Timeout" value={`${channel.timeout_ms} ms`} />
              <ChannelFact label="Credential" value={channel.credential_configured ? 'Configured' : 'Not configured'} />
            </div>
          </>
        )}
      </dl>

      <div className="mt-auto flex flex-wrap gap-2 pt-5">
        {channel.connection_providers.map((provider) => (
          <Button key={provider.provider_key} type="button" size="sm" className="min-h-11 rounded-[2px]" disabled={disabled} onClick={() => onManageConnection(provider)}>
            {activeManagedProvider?.provider_key === provider.provider_key ? 'Manage connection' : `Connect ${provider.name}`}
          </Button>
        ))}
        {!activeManagedProvider && (
          <Button type="button" size="sm" variant={channel.channel_type === 'whatsapp' ? 'outline' : 'default'} className="min-h-11 rounded-[2px]" disabled={disabled} onClick={onEdit}>
            {inherited ? 'Create override' : 'Edit settings'}
          </Button>
        )}
        {area === 'network' && channel.source === 'network' && !inheritedFromParent && (
          <Button type="button" size="sm" variant="outline" className="min-h-11 rounded-[2px]" disabled={disabled} onClick={onRevert}>
            Use inherited setting
          </Button>
        )}
      </div>
    </section>
  );
}

function ReadinessBadge({ channel }: { channel: ChannelConfiguration }) {
  const label = channel.available ? 'Ready' : channel.status === 'disabled' ? 'Disabled' : 'Needs attention';
  const className = channel.available
    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
    : channel.status === 'disabled'
      ? 'border-slate-200 bg-slate-100 text-slate-700'
      : 'border-amber-200 bg-amber-50 text-amber-900';
  return <span className={`rounded-full border px-2 py-1 text-[11px] font-semibold ${className}`}>{label}</span>;
}

function ChannelFact({ label, value, breakAll = false }: { label: string; value: string; breakAll?: boolean }) {
  return <div><dt className="font-medium text-[var(--text-secondary)]">{label}</dt><dd className={`mt-0.5 text-[var(--text-primary)] ${breakAll ? 'break-all' : 'break-words'}`}>{value}</dd></div>;
}

function ChannelEditor({ area, channel, draft, error, pending, dirty, onChange, onClose, onSave }: {
  area: NotificationArea;
  channel: ChannelConfiguration | undefined;
  draft: ChannelDraft | null;
  error: ApiError | null;
  pending: boolean;
  dirty: boolean;
  onChange: (draft: ChannelDraft) => void;
  onClose: () => void;
  onSave: (input: ReplaceChannelConfigurationInput) => void;
}) {
  const [localError, setLocalError] = useState('');
  if (!channel || !draft) return null;

  const inherited = area === 'network' && channel.revision === '0';
  const hasExactCredential = channel.credential_configured && !inherited;
  const errorMessage = localError || channelMutationError(error);
  const staleRevision = Boolean(error && (error.status === 409 || error.code === 'revision_conflict'));
  const permissionLost = Boolean(error && [401, 403].includes(error.status));

  function updateDraft(change: Partial<ChannelDraft>) {
    setLocalError('');
    onChange({ ...draft!, ...change });
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const endpointURL = draft!.endpointURL.trim();
    const credential = draft!.credential.trim();
    const timeoutMs = Number(draft!.timeoutMs);
    if (draft!.status === 'enabled' && !endpointURL) {
      setLocalError('Add the provider endpoint before enabling delivery.');
      return;
    }
    if (draft!.credentialAction === 'replace' && !credential) {
      setLocalError('Enter the new credential, or choose another credential option.');
      return;
    }
    if (!Number.isInteger(timeoutMs) || timeoutMs < 250 || timeoutMs > 5000) {
      setLocalError('Enter a request timeout from 250 to 5000 milliseconds.');
      return;
    }
    if (draft!.status === 'enabled' && draft!.credentialAction === 'clear') {
      setLocalError('Disable delivery before clearing its credential.');
      return;
    }
    if (draft!.status === 'enabled' && draft!.credentialAction === 'preserve' && !hasExactCredential) {
      setLocalError(inherited
        ? 'An enabled Network override needs its own credential. Inherited credentials are never copied.'
        : 'Add a credential before enabling delivery.');
      return;
    }

    const input: ReplaceChannelConfigurationInput = {
      status: draft!.status,
      driver_key: channel!.driver_key,
      name: channel!.name,
      sender_identity: draft!.senderIdentity.trim() || undefined,
      endpoint_url: endpointURL || undefined,
      timeout_ms: timeoutMs,
      revision: draft!.revision,
      ...(draft!.credentialAction === 'replace' ? { credential } : {}),
      ...(draft!.credentialAction === 'clear' ? { credential: null } : {}),
    };
    onSave(input);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !dirty && onClose()}>
      <DialogContent className="max-w-[620px]" closeDisabled={pending || dirty}>
        <DialogHeader>
          <DialogTitle>{inherited ? 'Create' : 'Edit'} {channelLabels[channel.channel_type]} {inherited ? 'override' : 'delivery'}</DialogTitle>
          <DialogDescription>
            {inherited
              ? 'Saving creates an exact Network configuration. Inherited credentials are not copied into it.'
              : `Update the ${area === 'platform' ? 'Platform default' : 'Network override'} without exposing the saved credential.`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} aria-busy={pending}>
          <DialogBody className="max-h-[65vh] space-y-4 overflow-y-auto">
            {errorMessage && <Notice tone="error">{errorMessage}</Notice>}
            {error?.status === 409 && (
              <p className="text-xs leading-5 text-[var(--text-secondary)]">
                The latest saved values were reloaded in the background. Copy anything you need, then discard this draft and reopen the editor to review them.
              </p>
            )}

            <EditorField label="Delivery status" htmlFor="channel-status">
              <select
                id="channel-status"
                className="h-11 w-full rounded-[2px] border border-[var(--border-strong)] bg-white px-3 text-sm sm:max-w-60"
                disabled={pending}
                value={draft.status}
                onChange={(event) => updateDraft({ status: event.target.value as ChannelDraft['status'] })}
              >
                <option value="enabled">Enabled</option>
                <option value="disabled">Disabled</option>
              </select>
              {area === 'network' && draft.status === 'disabled' && (
                <p className="mt-1.5 text-xs leading-5 text-amber-800">A disabled Network override blocks inherited delivery.</p>
              )}
            </EditorField>

            <EditorField label="Provider endpoint" htmlFor="channel-endpoint">
              <Input
                id="channel-endpoint"
                type="url"
                inputMode="url"
                autoComplete="url"
                className="h-11 rounded-[2px] text-sm"
                disabled={pending}
                maxLength={2048}
                placeholder="https://provider.example/v1/send"
                required={draft.status === 'enabled'}
                value={draft.endpointURL}
                onChange={(event) => updateDraft({ endpointURL: event.target.value })}
              />
              <p className="mt-1.5 text-xs leading-5 text-[var(--text-secondary)]">Use the exact HTTPS send endpoint without credentials or query parameters.</p>
            </EditorField>

            <EditorField label="Sender identity" htmlFor="channel-sender">
              <Input
                id="channel-sender"
                className="h-11 rounded-[2px] text-sm"
                disabled={pending}
                maxLength={320}
                placeholder={channel.channel_type === 'mail' ? 'Community <hello@example.com>' : 'Approved sender'}
                value={draft.senderIdentity}
                onChange={(event) => updateDraft({ senderIdentity: event.target.value })}
              />
              <p className="mt-1.5 text-xs leading-5 text-[var(--text-secondary)]">Use an identity already approved by the provider.</p>
            </EditorField>

            <EditorField label="Request timeout" htmlFor="channel-timeout">
              <div className="flex items-center gap-2">
                <Input
                  id="channel-timeout"
                  type="number"
                  inputMode="numeric"
                  className="h-11 w-36 rounded-[2px] text-sm"
                  disabled={pending}
                  min={250}
                  max={5000}
                  step={250}
                  required
                  value={draft.timeoutMs}
                  onChange={(event) => updateDraft({ timeoutMs: event.target.value })}
                />
                <span className="text-sm text-[var(--text-secondary)]">milliseconds</span>
              </div>
              <p className="mt-1.5 text-xs leading-5 text-[var(--text-secondary)]">Allowed range: 250–5000 ms. Keep this bounded so failed providers do not hold requests open.</p>
            </EditorField>

            <fieldset className="border-t border-[var(--border)] pt-4">
              <legend className="text-sm font-semibold text-[var(--text-primary)]">Credential</legend>
              <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
                Credentials are write-only. Keeping the current value never sends it back to the browser.
              </p>
              <div className="mt-2 grid gap-1 sm:grid-cols-3" role="radiogroup" aria-label="Credential action">
                <CredentialChoice label={hasExactCredential ? 'Keep current' : 'Keep empty'} value="preserve" draft={draft} disabled={pending} onChange={updateDraft} />
                <CredentialChoice label="Replace" value="replace" draft={draft} disabled={pending} onChange={updateDraft} />
                <CredentialChoice label="Clear" value="clear" draft={draft} disabled={pending || !hasExactCredential} onChange={updateDraft} />
              </div>
              {draft.credentialAction === 'replace' && (
                <div className="mt-3">
                  <label className="mb-1.5 block text-sm font-medium" htmlFor="channel-credential">New credential</label>
                  <Input
                    id="channel-credential"
                    type="password"
                    autoComplete="new-password"
                    className="h-11 rounded-[2px] text-sm"
                    disabled={pending}
                    maxLength={4096}
                    required
                    value={draft.credential}
                    onChange={(event) => updateDraft({ credential: event.target.value })}
                  />
                  <p className="mt-1.5 text-xs leading-5 text-[var(--text-secondary)]">Paste the provider credential. It will not be shown again after saving.</p>
                </div>
              )}
              {draft.credentialAction === 'clear' && (
                <p className="mt-2 border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-950">
                  Clearing removes the saved credential. Disable delivery before saving this change.
                </p>
              )}
            </fieldset>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>{dirty ? 'Discard changes' : 'Cancel'}</Button>
            <Button type="submit" disabled={pending || !dirty || staleRevision || permissionLost}>{pending ? 'Saving…' : inherited ? 'Create override' : 'Save changes'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CredentialChoice({ label, value, draft, disabled, onChange }: {
  label: string;
  value: CredentialAction;
  draft: ChannelDraft;
  disabled: boolean;
  onChange: (change: Partial<ChannelDraft>) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[2px] border border-[var(--border)] px-3 text-sm has-[:checked]:border-[var(--accent)] has-[:checked]:bg-[var(--surface-2)] has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
      <input type="radio" name="credential-action" value={value} checked={draft.credentialAction === value} disabled={disabled} onChange={() => onChange({ credentialAction: value, credential: '' })} />
      {label}
    </label>
  );
}

function RevertDialog({ channel, error, pending, onClose, onConfirm }: {
  channel: ChannelConfiguration | null;
  error: ApiError | null;
  pending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const staleRevision = Boolean(error && (error.status === 409 || error.code === 'revision_conflict'));
  return (
    <Dialog open={Boolean(channel)} onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent closeDisabled={pending}>
        <DialogHeader>
          <DialogTitle>Use the inherited {channel ? channelLabels[channel.channel_type] : ''} setting?</DialogTitle>
          <DialogDescription>
            This removes the current Network override. The nearest parent Network or Platform configuration becomes effective immediately.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {error && <Notice tone="error">{channelMutationError(error, 'revert')}</Notice>}
          <p className="text-sm leading-6 text-[var(--text-secondary)]">The Network endpoint, sender, status, timeout, and credential are removed together.</p>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Keep override</Button>
          <Button type="button" disabled={pending || staleRevision} onClick={onConfirm}>{pending ? 'Reverting…' : 'Use inherited setting'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditorField({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return <div><label className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]" htmlFor={htmlFor}>{label}</label>{children}</div>;
}

function Notice({ tone, children }: { tone: 'success' | 'warning' | 'error'; children: React.ReactNode }) {
  const classes = tone === 'success'
    ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
    : tone === 'warning'
      ? 'border-amber-500 bg-amber-50 text-amber-950'
      : 'border-red-600 bg-red-50 text-red-900';
  return <div className={`mb-4 border-l-4 px-3 py-2 text-[13px] leading-5 ${classes}`} role={tone === 'error' ? 'alert' : 'status'}>{children}</div>;
}

function ChannelLoadingState() {
  return <div className="grid max-w-6xl gap-3 xl:grid-cols-3" aria-label="Loading notification delivery settings" aria-busy="true">{channelTypes.map((type) => <div key={type} className="h-64 animate-pulse border border-[var(--border)] bg-white p-4"><div className="h-5 w-24 rounded bg-slate-200" /><div className="mt-6 h-3 w-full rounded bg-slate-100" /><div className="mt-3 h-3 w-2/3 rounded bg-slate-100" /></div>)}</div>;
}

function channelDraft(channel: ChannelConfiguration): ChannelDraft {
  return {
    status: channel.status,
    senderIdentity: channel.sender_identity ?? '',
    endpointURL: channel.endpoint_url ?? '',
    timeoutMs: String(channel.timeout_ms),
    credentialAction: 'preserve',
    credential: '',
    revision: channel.revision,
  };
}

function sameDraft(draft: ChannelDraft, channel: ChannelConfiguration): boolean {
  return draft.status === channel.status
    && draft.senderIdentity === (channel.sender_identity ?? '')
    && draft.endpointURL === (channel.endpoint_url ?? '')
    && draft.timeoutMs === String(channel.timeout_ms)
    && draft.credentialAction === 'preserve'
    && draft.credential === '';
}

function hasCompleteChannelSet(channels: readonly ChannelConfiguration[]): boolean {
  return channels.length === channelTypes.length
    && channelTypes.every((type) => channels.filter((channel) => channel.channel_type === type).length === 1);
}

function isConnectionError(error: Error): boolean {
  return error instanceof ApiError && (error.status === 0 || error.code === 'request_timeout');
}

function channelMutationError(error: ApiError | null, action: 'save' | 'revert' = 'save'): string {
  if (!error) return '';
  if (error.status === 409 || error.code === 'revision_conflict') {
    return action === 'save'
      ? 'This channel changed elsewhere. Your draft is preserved. Discard it and reopen the latest settings before trying again.'
      : 'This channel changed elsewhere, so the override was not removed. Close this confirmation and try again from the latest settings.';
  }
  if ([401, 403].includes(error.status)) return 'You no longer have permission to change these settings.';
  if (error.status === 0 || error.code === 'request_timeout') return 'The change was not saved. Check your connection and try again.';
  if (error.status === 400 || error.code === 'invalid_channel_configuration') return 'Check the endpoint, sender, timeout, and credential choices, then try again.';
  return action === 'save' ? 'The channel settings were not saved. Please try again.' : 'The Network override was not removed. Please try again.';
}

function managedConnectionPollInterval(connection: ManagedChannelConnectionState | undefined): number | false {
  if (!connection || (connection.status !== 'connecting' && connection.status !== 'awaiting_artifact')) return false;
  return Math.min(5_000, Math.max(1_000, connection.poll_after_ms ?? 2_000));
}
