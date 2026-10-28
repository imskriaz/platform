'use client';

import {
  ApiError,
  type ChannelConfiguration,
  type ManagedChannelConnectionProvider,
  type ManagedChannelConnectionState,
  type NotificationTransport,
  type ReplaceChannelConfigurationInput,
  useDeleteNetworkChannel,
  useAuthSession,
  useDisconnectManagedChannelConnection,
  useManagedChannelConnection,
  useNetworkChannels,
  usePlatformChannels,
  useStartManagedChannelConnection,
  useRecoverManagedChannelConnection,
  useUpdateNetworkChannel,
  useUpdatePlatformChannel,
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
  PermissionState,
} from '@platform/ui';
import { useEffect, useState } from 'react';
import { useSiteHref } from '@/components/SitePathProvider';
import { text } from '@/lib/text';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import {
  ManagedChannelConnectionDialog,
  type NotificationArea,
} from './ManagedChannelConnectionDialog';
import { notificationSettingsFields } from './settingsFieldDefinitions';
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

const channelTypes: readonly NotificationTransport[] = ['mail', 'sms', 'whatsapp', 'push'];

const channelLabels: Record<NotificationTransport, string> = {
  mail: 'Mail',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  push: 'Push',
};

export function NotificationDeliveryWorkspace({ area }: { area: NotificationArea }) {
  const siteHref = useSiteHref();
  const session = useAuthSession();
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
  const recoverConnection = useRecoverManagedChannelConnection(area);
  const disconnectConnection = useDisconnectManagedChannelConnection(area);
  const resetStart = startConnection.reset;
  const resetRecovery = recoverConnection.reset;
  const resetDisconnect = disconnectConnection.reset;
  useEffect(() => {
    setSelectedConnection(null);
    resetStart(); resetRecovery(); resetDisconnect();
  }, [area, session.data?.user?.id, resetStart, resetRecovery, resetDisconnect]);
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
        <div className="grid max-w-6xl gap-3 md:grid-cols-2 xl:grid-cols-4" aria-busy={query.isFetching || pending}>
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
                  recoverConnection.reset();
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
        key={`${area}:${session.data?.user?.id ?? 'signed-out'}`}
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
        recoverError={recoverConnection.error}
        recoverPending={recoverConnection.isPending}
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
              : `${selectedProvider?.name ?? 'Provider'} delivery is disabled and local credentials were removed. Remove Platform from the provider account if it is still listed.`);
          },
        })}
        onRecover={(onSuccess) => selectedConnection && recoverConnection.mutate({
          channelId: selectedConnection.channelId, providerKey: selectedConnection.providerKey,
        }, {
          onSuccess: (recovered) => {
            setSelectedConnection((current) => current && ({ ...current, channelId: recovered.channel_id }));
            startConnection.reset();
            onSuccess(recovered);
          },
          onError: () => { void query.refetch(); void connectionQuery.refetch(); },
        })}
        onClose={() => {
          if (startConnection.isPending || recoverConnection.isPending || disconnectConnection.isPending) return;
          setSelectedConnection(null);
          startConnection.reset();
          recoverConnection.reset();
          disconnectConnection.reset();
        }}
        pluginsHref={siteHref(area === 'platform' ? '/admin/platform/plugins' : '/admin/network/plugins')}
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
    <section className="flex h-full flex-col border border-[var(--border-strong)] bg-[var(--surface)] p-4 shadow-sm" aria-labelledby={`${channel.channel_type}-channel-title`}>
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
        <p className="mt-3 border-l-4 border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-2 text-xs leading-5 text-[var(--warning)]">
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
          <Button key={provider.provider_key} type="button" size="sm" className="min-h-11" disabled={disabled} onClick={() => onManageConnection(provider)}>
            {activeManagedProvider?.provider_key === provider.provider_key ? 'Manage connection' : `Connect ${provider.name}`}
          </Button>
        ))}
        {!activeManagedProvider && (
          <Button type="button" size="sm" variant={channel.channel_type === 'whatsapp' ? 'outline' : 'default'} className="min-h-11" disabled={disabled} onClick={onEdit}>
            {inherited ? 'Create override' : 'Edit settings'}
          </Button>
        )}
        {area === 'network' && channel.source === 'network' && !inheritedFromParent && (
          <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={disabled} onClick={onRevert}>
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
    ? 'border-[var(--success-border)] bg-[var(--success-surface)] text-[var(--success)]'
    : channel.status === 'disabled'
      ? 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-primary)]'
      : 'border-[var(--warning-border)] bg-[var(--warning-surface)] text-[var(--warning)]';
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

            <AdminFormControl
              disabled={pending}
              field={notificationSettingsFields.status}
              options={[{ label: 'Enabled', value: 'enabled' }, { label: 'Disabled', value: 'disabled' }]}
              value={draft.status}
              onChange={(status) => updateDraft({ status: text(status) as ChannelDraft['status'] })}
            />
            {area === 'network' && draft.status === 'disabled' && (
              <p className="text-xs leading-5 text-[var(--warning)]">A disabled Network override blocks inherited delivery.</p>
            )}

            <AdminFormControl
              disabled={pending}
              field={{
                ...notificationSettingsFields.endpoint_url,
                input: {
                  ...notificationSettingsFields.endpoint_url.input,
                  required: draft.status === 'enabled',
                },
              }}
              value={draft.endpointURL}
              onChange={(endpointURL) => updateDraft({ endpointURL: text(endpointURL) })}
            />

            <AdminFormControl
              disabled={pending}
              field={{
                ...notificationSettingsFields.sender_identity,
                general: {
                  ...notificationSettingsFields.sender_identity.general,
                  placeholder: channel.channel_type === 'mail' ? 'Community <hello@example.com>' : 'Approved sender',
                },
              }}
              value={draft.senderIdentity}
              onChange={(senderIdentity) => updateDraft({ senderIdentity: text(senderIdentity) })}
            />

            <AdminFormControl
              disabled={pending}
              field={notificationSettingsFields.timeout_ms}
              value={draft.timeoutMs}
              onChange={(timeoutMs) => updateDraft({ timeoutMs: timeoutMs === null ? '' : String(timeoutMs) })}
            />

            <fieldset className="border-t border-[var(--border)] pt-4">
              <legend className="sr-only">Credential</legend>
              <AdminFormControl
                disabled={pending}
                field={notificationSettingsFields.credential_action}
                options={[
                  { label: hasExactCredential ? 'Keep current' : 'Keep empty', value: 'preserve' },
                  { label: 'Replace', value: 'replace' },
                  ...(hasExactCredential ? [{ label: 'Clear', value: 'clear' }] : []),
                ]}
                value={draft.credentialAction}
                onChange={(credentialAction) => updateDraft({ credentialAction: text(credentialAction) as CredentialAction, credential: '' })}
              />
              {draft.credentialAction === 'replace' && (
                <div className="mt-3">
                  <AdminFormControl
                    field={notificationSettingsFields.credential}
                    disabled={pending}
                    value={draft.credential}
                    onChange={(credential) => updateDraft({ credential: text(credential) })}
                  />
                </div>
              )}
              {draft.credentialAction === 'clear' && (
                <p className="mt-2 border-l-4 border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-2 text-xs leading-5 text-[var(--warning)]">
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

function Notice({ tone, children }: { tone: 'success' | 'warning' | 'error'; children: React.ReactNode }) {
  const classes = tone === 'success'
    ? 'border-[var(--success-border)] bg-[var(--success-surface)] text-[var(--success)]'
    : tone === 'warning'
      ? 'border-[var(--warning-border)] bg-[var(--warning-surface)] text-[var(--warning)]'
      : 'border-[var(--danger-border)] bg-[var(--danger-surface)] text-[var(--danger)]';
  return <div className={`mb-4 border-l-4 px-3 py-2 text-[13px] leading-5 ${classes}`} role={tone === 'error' ? 'alert' : 'status'}>{children}</div>;
}


function ChannelLoadingState() {
  return <div className="grid max-w-6xl gap-3 md:grid-cols-2 xl:grid-cols-4" aria-label="Loading notification delivery settings" aria-busy="true">{channelTypes.map((type) => <div key={type} className="h-64 animate-pulse border border-[var(--border)] bg-[var(--surface)] p-4"><div className="h-5 w-24 rounded-[var(--site-control-radius)] bg-[var(--surface-2)]" /><div className="mt-6 h-3 w-full rounded-[var(--site-control-radius)] bg-[var(--surface-2)]" /><div className="mt-3 h-3 w-2/3 rounded-[var(--site-control-radius)] bg-[var(--surface-2)]" /></div>)}</div>;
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
