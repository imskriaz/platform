import type { PoolClient } from 'pg';
import { withTransaction } from '../../database/pool.ts';
import type { TransactionContext } from '../../database/pool.ts';
import { InvalidNotificationError, NotificationRevisionConflictError } from './errors.ts';
import { notificationEndpointURL } from './http-driver.ts';
import { ChannelCredentialVault } from './credential-vault.ts';
import { DeliveryPayloadVault } from './payload-vault.ts';
import type { NotificationChannelDriverRegistry } from './registry.ts';
import type { ManagedChannelConnectionRegistry } from './connection-registry.ts';
import { managedChannelConnections } from './connection-registry.ts';
import type { ManagedChannelConnectionProviderDescriptor } from '@alumnicommons/notification-contracts';
import { coreNotificationDrivers } from './service.ts';
import type { CoreNotificationTransport } from './types.ts';
import { boundedInteger } from './validation.ts';

export type ChannelConfigurationScope = {
  networkId?: string;
  platformAdmin: boolean;
  networkAdmin: boolean;
};

export type ChannelConfiguration = {
  id: string;
  type: CoreNotificationTransport;
  source: 'platform' | 'network';
  sourceNetworkId?: string;
  sourceNetworkName?: string;
  status: 'enabled' | 'disabled';
  driverKey: string;
  name: string;
  senderIdentity?: string;
  endpointUrl?: string;
  credentialConfigured: boolean;
  available: boolean;
  timeoutMs: number;
  revision: string;
  connectionProviders: readonly ManagedChannelConnectionProviderDescriptor[];
};

export type ReplaceChannelConfigurationInput = Omit<
  ChannelConfiguration,
  | 'id'
  | 'source'
  | 'revision'
  | 'timeoutMs'
  | 'credentialConfigured'
  | 'available'
  | 'connectionProviders'
> & {
  endpointUrl?: string;
  timeoutMs?: number;
  credential?: string | null;
  revision: string;
};

type ConfigurationRow = {
  id: string;
  network_id: string | null;
  network_name: string | null;
  channel_type: CoreNotificationTransport;
  driver_key: string;
  name: string;
  status: 'enabled' | 'disabled';
  sender_identity: string | null;
  revision: string;
  endpoint_url: string | null;
  timeout_ms: string | null;
  credential_ciphertext: string | null;
  driver_active: boolean;
};

type ConfigurationRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class ChannelConfigurationService {
  private readonly runTransaction: ConfigurationRunner;
  private readonly drivers: NotificationChannelDriverRegistry;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly credentialVault: ChannelCredentialVault;
  private readonly payloadVault: DeliveryPayloadVault;
  private readonly connections: ManagedChannelConnectionRegistry;

  constructor(
    runTransaction: ConfigurationRunner = withTransaction,
    drivers: NotificationChannelDriverRegistry | undefined = undefined,
    environment: NodeJS.ProcessEnv = process.env,
    connections: ManagedChannelConnectionRegistry = managedChannelConnections([], environment),
  ) {
    this.runTransaction = runTransaction;
    this.drivers = drivers ?? coreNotificationDrivers([], environment);
    this.environment = environment;
    this.credentialVault = new ChannelCredentialVault(environment);
    this.payloadVault = new DeliveryPayloadVault(environment);
    this.connections = connections;
  }

  async list(scope: ChannelConfigurationScope): Promise<ChannelConfiguration[]> {
    authorizeScope(scope);
    const configurations = await this.runTransaction(
      configurationContext(scope),
      (client) => listConfigurations(
        client, scope, this.drivers, this.payloadVault.ready(),
      ),
    );
    return configurations.map((configuration) => this.#withConnections(configuration, scope));
  }

  replace(
    scope: ChannelConfigurationScope,
    input: ReplaceChannelConfigurationInput,
  ): Promise<ChannelConfiguration> {
    authorizeScope(scope);
    const normalized = validateConfiguration(
      input, this.drivers, this.environment,
      scope.networkId === undefined ? 'platform' : 'network',
    );
    return this.runTransaction(configurationContext(scope), async (client) => {
      await lockConfiguration(client, scope.networkId, normalized.type);
      const current = await client.query<{
        id: string; driver_key: string; status: 'enabled' | 'disabled'; revision: string;
      }>(`
        SELECT id::TEXT, driver_key, status, revision::TEXT
        FROM channels
        WHERE network_id IS NOT DISTINCT FROM $1::BIGINT
          AND site_id IS NULL AND channel_key = $2
        FOR UPDATE
      `, [scope.networkId ?? null, `core.${normalized.type}`]);
      const row = current.rows[0];
      if ((row?.revision ?? '0') !== normalized.revision) {
        throw new NotificationRevisionConflictError();
      }
      if (row) {
        const currentDriver = this.drivers.resolve(row.driver_key, normalized.type);
        if (currentDriver.configurationMode === 'managed' && row.status === 'enabled') {
          throw new InvalidNotificationError(
            'Disconnect the managed notification channel before replacing it.',
          );
        }
      }
      const saved = row
        ? await client.query<{ id: string }>(`
            UPDATE channels
            SET driver_key = $2, name = $3, status = $4, sender_identity = $5, priority = 100
            WHERE id = $1::BIGINT
            RETURNING id::TEXT
          `, [row.id, normalized.driverKey, normalized.name, normalized.status, normalized.senderIdentity ?? null])
        : await client.query<{ id: string }>(`
            INSERT INTO channels (
              network_id, site_id, channel_key, channel_type, driver_key,
              name, status, sender_identity, priority
            ) VALUES ($1::BIGINT, NULL, $2, $3, $4, $5, $6, $7, 100)
            RETURNING id::TEXT
          `, [scope.networkId ?? null, `core.${normalized.type}`, normalized.type,
            normalized.driverKey, normalized.name, normalized.status,
            normalized.senderIdentity ?? null])
      ;
      const channelId = saved.rows[0]?.id;
      if (!channelId) throw new Error('The channel configuration was not saved.');
      await client.query(`
        DELETE FROM channel_meta
        WHERE channel_id = $1::BIGINT AND meta_key IN ('endpoint_url', 'timeout_ms')
      `, [channelId]);
      const metadata = [
        ['endpoint_url', normalized.endpointUrl],
      ].filter((entry): entry is [string, string] => entry[1] !== undefined);
      for (const [key, value] of metadata) {
        await client.query(`
          INSERT INTO channel_meta (channel_id, meta_key, value_kind, value_text)
          VALUES ($1::BIGINT, $2, 'text', $3)
        `, [channelId, key, value]);
      }
      await client.query(`
        INSERT INTO channel_meta (channel_id, meta_key, value_kind, value_integer)
        VALUES ($1::BIGINT, 'timeout_ms', 'integer', $2::BIGINT)
      `, [channelId, normalized.timeoutMs]);
      if (normalized.credential !== undefined) {
        await client.query(`
          DELETE FROM channel_meta
          WHERE channel_id = $1::BIGINT AND meta_key = 'credential_ciphertext'
        `, [channelId]);
        if (normalized.credential !== null) {
          const ciphertext = this.credentialVault.seal({
            id: channelId,
            ...(scope.networkId === undefined ? {} : { networkId: scope.networkId }),
            channelKey: `core.${normalized.type}`,
            type: normalized.type,
            driverKey: normalized.driverKey,
            metadata: {},
          }, normalized.credential);
          await client.query(`
            INSERT INTO channel_meta (channel_id, meta_key, value_kind, value_text)
            VALUES ($1::BIGINT, 'credential_ciphertext', 'text', $2)
          `, [channelId, ciphertext]);
        }
      }
      const listed = await listOne(client, channelId);
      if (!listed) throw new Error('The saved channel configuration was not returned.');
      const configuration = configurationFromRow(listed, this.drivers, this.payloadVault.ready());
      if (configuration.status === 'enabled' && !configuration.available) {
        throw new InvalidNotificationError('Enabled channels must have a usable endpoint and credential.');
      }
      return this.#withConnections(configuration, scope);
    });
  }

  inherit(
    scope: ChannelConfigurationScope,
    type: CoreNotificationTransport,
    revision: string,
  ): Promise<ChannelConfiguration> {
    authorizeScope(scope);
    if (scope.networkId === undefined) {
      throw new InvalidNotificationError('Platform channel defaults cannot inherit.');
    }
    if (!/^[1-9][0-9]*$/u.test(revision)) {
      throw new InvalidNotificationError('The channel configuration revision is invalid.');
    }
    return this.runTransaction(configurationContext(scope), async (client) => {
      await lockConfiguration(client, scope.networkId, type);
      const current = await client.query<{
        id: string; driver_key: string; status: 'enabled' | 'disabled'; revision: string;
      }>(`
        SELECT id::TEXT, driver_key, status, revision::TEXT
        FROM channels
        WHERE network_id = $1::BIGINT AND site_id IS NULL AND channel_key = $2
        FOR UPDATE
      `, [scope.networkId, `core.${type}`]);
      const exact = current.rows[0];
      if (!exact || exact.revision !== revision) throw new NotificationRevisionConflictError();
      const driver = this.drivers.resolve(exact.driver_key, type);
      if (driver.configurationMode === 'managed' && exact.status === 'enabled') {
        throw new InvalidNotificationError('Disconnect the managed notification channel before inheriting.');
      }
      const removed = await client.query(`
        DELETE FROM channels
        WHERE id = $1::BIGINT AND revision = $2::BIGINT
      `, [exact.id, revision]);
      if (removed.rowCount !== 1) {
        throw new NotificationRevisionConflictError();
      }
      const inherited = await listConfigurations(
        client, scope, this.drivers, this.payloadVault.ready(),
      );
      const result = inherited.find((configuration) => configuration.type === type);
      if (!result) throw new Error('The inherited Platform channel was not found.');
      return this.#withConnections(result, scope);
    });
  }

  #withConnections(
    configuration: ChannelConfiguration,
    scope: ChannelConfigurationScope,
  ): ChannelConfiguration {
    return {
      ...configuration,
      connectionProviders: this.connections.descriptors(
        configuration.type,
        scope.networkId === undefined ? 'platform' : 'network',
      ),
    };
  }
}

async function lockConfiguration(
  client: PoolClient,
  networkId: string | undefined,
  type: CoreNotificationTransport,
): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `channel-configuration:${networkId ?? 'platform'}:${type}`,
  ]);
}

async function listConfigurations(
  client: PoolClient,
  scope: ChannelConfigurationScope,
  drivers: NotificationChannelDriverRegistry,
  payloadReady: boolean,
): Promise<ChannelConfiguration[]> {
      const result = await client.query<ConfigurationRow>(`
        WITH ancestors AS (
          SELECT network_id, depth FROM network_ancestor_chain($1::BIGINT)
        ), scoped AS (
          SELECT DISTINCT ON (channel_type)
            channel.id, channel.network_id, channel.channel_type, channel.driver_key,
            channel.name, channel.status, channel.sender_identity, channel.revision,
            source_network.name AS network_name
          FROM channels AS channel
          LEFT JOIN ancestors AS ancestor ON ancestor.network_id=channel.network_id
          LEFT JOIN networks AS source_network ON source_network.id=channel.network_id
          WHERE channel.site_id IS NULL
            AND channel.channel_type IN ('mail', 'sms', 'whatsapp')
            AND channel.channel_key = 'core.' || channel.channel_type
            AND (
              ($1::BIGINT IS NULL AND channel.network_id IS NULL)
              OR ($1::BIGINT IS NOT NULL AND (ancestor.network_id IS NOT NULL OR channel.network_id IS NULL))
            )
          ORDER BY channel_type, ancestor.depth DESC NULLS LAST, priority, id
        )
        SELECT scoped.id::TEXT, scoped.network_id::TEXT, scoped.channel_type,
               scoped.driver_key, scoped.name, scoped.status, scoped.sender_identity,
               scoped.network_name,
               CASE
                 WHEN $1::BIGINT IS NOT NULL AND scoped.network_id IS DISTINCT FROM $1::BIGINT THEN '0'
                 ELSE scoped.revision::TEXT
               END AS revision,
               MAX(meta.value_text) FILTER (
                 WHERE meta.meta_key = 'endpoint_url' AND meta.value_kind = 'text'
               ) AS endpoint_url,
               (MAX(meta.value_integer) FILTER (
                 WHERE meta.meta_key = 'timeout_ms' AND meta.value_kind = 'integer'
               ))::TEXT AS timeout_ms,
               MAX(meta.value_text) FILTER (
                 WHERE meta.meta_key = 'credential_ciphertext' AND meta.value_kind = 'text'
               ) AS credential_ciphertext,
               CASE WHEN SPLIT_PART(scoped.driver_key, '.', 1) = 'core' THEN TRUE ELSE
                 effective_network_package_status(
                   $1::BIGINT, SPLIT_PART(scoped.driver_key, '.', 1), 'module'
                 ) = 'enabled'
               END AS driver_active
        FROM scoped
        LEFT JOIN channel_meta AS meta ON meta.channel_id = scoped.id
          AND meta.meta_key NOT LIKE 'state.%'
        GROUP BY scoped.id, scoped.network_id, scoped.network_name, scoped.channel_type, scoped.driver_key,
                 scoped.name, scoped.status, scoped.sender_identity, scoped.revision
        ORDER BY scoped.channel_type
      `, [scope.networkId ?? null]);
      return result.rows.map((row) => configurationFromRow(row, drivers, payloadReady));
}

async function listOne(client: PoolClient, channelId: string): Promise<ConfigurationRow | undefined> {
  const result = await client.query<ConfigurationRow>(`
    SELECT channel.id::TEXT, channel.network_id::TEXT, channel.channel_type,
           channel.driver_key, channel.name, channel.status, channel.sender_identity,
           source_network.name AS network_name,
           channel.revision::TEXT,
           MAX(meta.value_text) FILTER (
             WHERE meta.meta_key = 'endpoint_url' AND meta.value_kind = 'text'
           ) AS endpoint_url,
           (MAX(meta.value_integer) FILTER (
             WHERE meta.meta_key = 'timeout_ms' AND meta.value_kind = 'integer'
           ))::TEXT AS timeout_ms,
           MAX(meta.value_text) FILTER (
             WHERE meta.meta_key = 'credential_ciphertext' AND meta.value_kind = 'text'
           ) AS credential_ciphertext,
           CASE WHEN SPLIT_PART(channel.driver_key, '.', 1) = 'core' THEN TRUE ELSE
             effective_network_package_status(
               channel.network_id, SPLIT_PART(channel.driver_key, '.', 1), 'module'
             ) = 'enabled'
           END AS driver_active
    FROM channels AS channel
    LEFT JOIN networks AS source_network ON source_network.id=channel.network_id
    LEFT JOIN channel_meta AS meta ON meta.channel_id = channel.id
      AND meta.meta_key NOT LIKE 'state.%'
    WHERE channel.id = $1::BIGINT
    GROUP BY channel.id, source_network.name
  `, [channelId]);
  return result.rows[0];
}

function authorizeScope(scope: ChannelConfigurationScope): void {
  if (!scope.platformAdmin && !(scope.networkId !== undefined && scope.networkAdmin)) {
    throw new InvalidNotificationError('Channel configuration requires Platform or Network authority.');
  }
  if (scope.networkId !== undefined && !/^[1-9][0-9]*$/u.test(scope.networkId)) {
    throw new InvalidNotificationError('The channel Network is invalid.');
  }
}

function configurationContext(scope: ChannelConfigurationScope): TransactionContext {
  return {
    networkId: scope.networkId,
    platformAdmin: scope.platformAdmin,
    networkAdmin: scope.networkAdmin,
  };
}

function validateConfiguration(
  input: ReplaceChannelConfigurationInput,
  drivers: NotificationChannelDriverRegistry,
  environment: NodeJS.ProcessEnv,
  scope: 'platform' | 'network',
): ReplaceChannelConfigurationInput & { timeoutMs: number } {
  const driver = drivers.resolve(input.driverKey, input.type);
  if (driver.configurationMode === 'managed') {
    throw new InvalidNotificationError('This notification driver is managed through its connection workflow.');
  }
  if (!drivers.supportsScope(input.driverKey, scope)) {
    throw new InvalidNotificationError('The notification driver does not support this configuration scope.');
  }
  const name = input.name.trim();
  if (name.length === 0 || Buffer.byteLength(name, 'utf8') > 160) {
    throw new InvalidNotificationError('The channel name is invalid.');
  }
  const senderIdentity = input.senderIdentity?.trim();
  if (senderIdentity !== undefined && (senderIdentity.length === 0 || Buffer.byteLength(senderIdentity, 'utf8') > 255)) {
    throw new InvalidNotificationError('The sender identity is invalid.');
  }
  if (input.endpointUrl !== undefined) {
    try { notificationEndpointURL(input.endpointUrl, environment); } catch {
      throw new InvalidNotificationError('The provider endpoint is invalid.');
    }
  }
  if (input.credential !== undefined && input.credential !== null) {
    if (input.credential.trim().length === 0 || Buffer.byteLength(input.credential.trim(), 'utf8') > 4_096) {
      throw new InvalidNotificationError('The provider credential is invalid.');
    }
  }
  if (!/^(?:0|[1-9][0-9]*)$/u.test(input.revision)) {
    throw new InvalidNotificationError('The channel revision is invalid.');
  }
  return {
    ...input,
    name,
    ...(senderIdentity === undefined ? {} : { senderIdentity }),
    timeoutMs: boundedInteger(input.timeoutMs, 4_000, 250, 5_000),
  };
}

function configurationFromRow(
  row: ConfigurationRow,
  drivers: NotificationChannelDriverRegistry,
  payloadReady: boolean,
): ChannelConfiguration {
  const channel = {
    id: row.id,
    ...(row.network_id === null ? {} : { networkId: row.network_id }),
    channelKey: `core.${row.channel_type}`,
    type: row.channel_type,
    driverKey: row.driver_key,
    metadata: {
      ...(row.endpoint_url === null ? {} : { endpoint_url: row.endpoint_url }),
      ...(row.timeout_ms === null ? {} : { timeout_ms: Number(row.timeout_ms) }),
      ...(row.credential_ciphertext === null
        ? {}
        : { credential_ciphertext: row.credential_ciphertext }),
    },
  };
  let ready = false;
  try { ready = payloadReady && row.driver_active && row.status === 'enabled' && drivers.resolve(row.driver_key, row.channel_type).ready(channel); } catch {
    ready = false;
  }
  return {
    id: row.id,
    type: row.channel_type,
    source: row.network_id === null ? 'platform' : 'network',
    ...(row.network_id === null ? {} : {
      sourceNetworkId: row.network_id,
      ...(row.network_name === null ? {} : { sourceNetworkName: row.network_name }),
    }),
    status: row.status,
    driverKey: row.driver_key,
    name: row.name,
    ...(row.sender_identity === null ? {} : { senderIdentity: row.sender_identity }),
    ...(row.endpoint_url === null ? {} : { endpointUrl: row.endpoint_url }),
    credentialConfigured: row.credential_ciphertext !== null,
    available: ready,
    timeoutMs: boundedInteger(row.timeout_ms ?? undefined, 4_000, 250, 5_000),
    revision: row.revision,
    connectionProviders: [],
  };
}
