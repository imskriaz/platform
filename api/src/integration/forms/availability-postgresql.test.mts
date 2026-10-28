import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID, createHash } from 'node:crypto';
import { Client, type PoolClient } from 'pg';
import { createFieldDefinition, createFieldGroupDefinition } from '@platform/field';
import { SiteFieldSchemaRepository } from '../../core/field/schema-repository.ts';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { PostgreSQLFormsRepository } from '@platform/forms/server/repository';
import { FormUnavailableError } from '@platform/forms/server/errors';
import { replaceFormMeta, defaultFormMeta } from '@platform/forms/server/form-records';
import type { FormsRequestContext, FormsTransactionRunner } from '@platform/forms/server/types';

const connectionString = process.env.DATABASE_URL;
test('PostgreSQL schedules and total limits serialize all-owner empty responses and preserve accepted replay', {
  skip: connectionString ? false : 'PostgreSQL is required for response admission acceptance.', timeout: 45_000,
}, async (context) => {
  const clients = Array.from({ length: 3 }, () => new Client({ connectionString, connectionTimeoutMillis: 5_000, statement_timeout: 5_000 }));
  const [admin, first, second] = clients;
  let network = ''; let site = ''; let form = ''; const owners: string[] = [];
  const schemas = new SiteFieldSchemaRepository('form');
  const runner = (connection: Client): FormsTransactionRunner => async (identity, operation) => {
    await connection.query('BEGIN');
    try { await connection.query('SET LOCAL ROLE app_runtime'); await authority(connection, identity); const result = await operation(connection as unknown as PoolClient); await connection.query('COMMIT'); return result; }
    catch (error) { await connection.query('ROLLBACK'); throw error; }
  };
  try {
    await Promise.all(clients.map((client) => client.connect()));
    const suffix = randomUUID();
    await runner(admin)({ platformAdmin: true }, async (client) => {
      network = (await client.query("INSERT INTO networks(name) VALUES($1) RETURNING id::TEXT", [`Forms admission acceptance ${suffix}`])).rows[0].id;
      site = (await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,$2,$3,true,'public') RETURNING id::TEXT", [network, `Forms admission acceptance ${suffix}`, `https://admission-${suffix}.example.test`])).rows[0].id;
      for (const number of [1, 2]) {
        const owner = (await client.query("INSERT INTO users(email,display_name) VALUES($1,'Forms admission acceptance') RETURNING id::TEXT", [`admission-${suffix}-${number}@example.test`])).rows[0].id;
        await client.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,$2::BIGINT::TEXT,'member','active',NOW())", [network, owner]); owners.push(owner);
      }
      await authority(admin, { platformAdmin: true, networkId: network, siteId: site });
      const stored = await schemas.create(client, { networkId: network, siteId: site }, `admission-${suffix}`, [createFieldGroupDefinition({ key: 'page', label: 'Page', fields: [createFieldDefinition({ key: 'note', label: 'Note' }), createFieldDefinition({ key: 'extra', label: 'Extra' })] })]);
      form = (await client.query("INSERT INTO form(network_id,site_id,field_group_id,name,status,response_limit) VALUES($1,$2,$3,$4,'published',1) RETURNING id::TEXT", [network, site, stored.rootGroupId, `Forms admission acceptance ${suffix}`])).rows[0].id;
      await replaceFormMeta(client, { network_id: network, site_id: site } as TenantContext, form, { ...defaultFormMeta(), save_and_continue: true });
    });
    context.diagnostic(`Owned admission fixture Form ${form}; accepted receipts remain, fixture archived in cleanup.`);
    const tenant = { network_id: network, site_id: site } as TenantContext;
    const request = (owner: string): FormsRequestContext => ({ actor: { userId: owner, networkMember: true, platformAdmin: false, networkAdmin: false, siteAdmin: false }, transactionContext: { networkId: network, siteId: site, userId: owner } });
    const repositories = [new PostgreSQLFormsRepository(schemas, runner(first)), new PostgreSQLFormsRepository(schemas, runner(second))];
    const current = await repositories[0].get(tenant, request(owners[0]), form);
    const keys = [randomUUID(), randomUUID()]; const fingerprint = 'f'.repeat(64);
    const submit = (index: number, key = keys[index], revision = current.revision) => repositories[index].submit(tenant, request(owners[index]), form, key, revision, fingerprint, async () => undefined, async () => []);
    const results = await Promise.allSettled([submit(0), submit(1)]);
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    const rejected = results.find((result) => result.status === 'rejected') as PromiseRejectedResult;
    assert.ok(rejected.reason instanceof FormUnavailableError); assert.equal(rejected.reason.reason, 'limit_reached');
    const winner = results.findIndex((result) => result.status === 'fulfilled');
    await assert.rejects(runner(clients[2 - winner])({ networkId: network, siteId: site, userId: owners[1 - winner] }, (client) => client.query("INSERT INTO form_data(network_id,site_id,form_id,submission_key,field_id,submitted_by_user_id,value_kind,value_text) VALUES($1,$2,$3,$4,99999999,$5,'text','Foreign append')", [network, site, form, keys[winner], owners[1 - winner]])), (error: unknown) => (error as { code?: string; constraint?: string }).code === '23505' && (error as { constraint?: string }).constraint === 'form_data_receipt_owner_unique');
    assert.equal((await repositories[0].getPublished(tenant, request(owners[0]), form)).availability, 'limit_reached');
    await runner(admin)({ platformAdmin: true, networkId: network, siteId: site }, async (client) => { await client.query("UPDATE form SET closes_at=clock_timestamp()-INTERVAL '1 second' WHERE id=$1", [form]); });
    assert.equal((await submit(winner)).replayed, true);
    assert.equal((await repositories[winner].getReceipt(tenant, request(owners[winner]), form, keys[winner], async () => undefined)).replayed, true);
    const closed = await repositories[0].getPublished(tenant, request(owners[0]), form);
    assert.equal(closed.availability, 'closed');
    await assert.rejects(submit(0, randomUUID(), closed.revision), (error) => error instanceof FormUnavailableError && error.reason === 'closed');
    await assert.rejects(repositories[0].saveDraft(tenant, request(owners[0]), form, createHash('sha256').update(randomUUID()).digest(), closed.revision, '', new Date(Date.now() + 60_000), async () => [], async () => undefined), FormUnavailableError);
    await runner(admin)({ platformAdmin: true, networkId: network, siteId: site }, async (client) => { await client.query("UPDATE form SET closes_at=NULL,opens_at=clock_timestamp()+INTERVAL '1 hour',response_limit=2 WHERE id=$1", [form]); });
    assert.equal((await repositories[0].getPublished(tenant, request(owners[0]), form)).availability, 'not_open');
    await runner(admin)({ platformAdmin: true, networkId: network, siteId: site }, async (client) => { await client.query("UPDATE form SET opens_at=clock_timestamp(),closes_at=clock_timestamp()+INTERVAL '1 hour' WHERE id=$1", [form]); });
    const reopened = await repositories[0].getPublished(tenant, request(owners[0]), form);
    assert.equal(reopened.availability, 'open');
    const draftHash = createHash('sha256').update(randomUUID()).digest();
    const saved = await repositories[0].saveDraft(tenant, request(owners[0]), form, draftHash, reopened.revision, '', new Date(Date.now() + 60_000), async () => [], async () => undefined);
    const loser = 1 - winner; assert.equal((await submit(loser, keys[loser], reopened.revision)).replayed, false);
    assert.equal((await repositories[0].getPublished(tenant, request(owners[0]), form)).availability, 'limit_reached');
    assert.equal((await repositories[0].getDraft(tenant, request(owners[0]), form, draftHash, async () => undefined, async () => undefined)).version, saved.version);
    await runner(admin)({ platformAdmin: true, networkId: network, siteId: site }, async (client) => {
      assert.equal((await client.query('SELECT COUNT(*)::INTEGER AS count FROM form_submission_receipt WHERE form_id=$1', [form])).rows[0].count, 2);
      assert.equal((await client.query('SELECT COUNT(*)::INTEGER AS count FROM form_data WHERE form_id=$1', [form])).rows[0].count, 0);
      assert.equal((await client.query('SELECT COUNT(*)::INTEGER AS count FROM form_draft WHERE form_id=$1', [form])).rows[0].count, 1);
    });
    await runner(admin)({ platformAdmin: true, networkId: network, siteId: site }, async (client) => { await client.query('UPDATE form SET response_limit=3 WHERE id=$1', [form]); });
    const historicalKey = randomUUID();
    await runner(first)(request(owners[0]).transactionContext, async (client) => {
      for (const field of reopened.schema.groups[0].fields) {
        await client.query("INSERT INTO form_data(network_id,site_id,form_id,submission_key,field_id,submitted_by_user_id,value_kind,value_text) VALUES($1,$2,$3,$4,$5,$6,'text','Historical')", [network, site, form, historicalKey, field.id, owners[0]]);
      }
    });
    assert.equal((await repositories[0].getPublished(tenant, request(owners[0]), form)).availability, 'limit_reached');
    await runner(admin)({ platformAdmin: true, networkId: network, siteId: site }, async (client) => {
      await client.query('UPDATE form SET response_limit=4 WHERE id=$1', [form]);
    });
    assert.equal((await repositories[0].getPublished(tenant, request(owners[0]), form)).availability, 'open');
    await runner(admin)({ platformAdmin: true, networkId: network, siteId: site }, async (client) => { await client.query("UPDATE form SET opens_at=NULL,closes_at=clock_timestamp()+INTERVAL '3 seconds',response_limit=4 WHERE id=$1", [form]); });
    const timed = await repositories[0].getPublished(tenant, request(owners[0]), form);
    const timedHash = createHash('sha256').update(randomUUID()).digest();
    const timedDraft = await repositories[0].saveDraft(tenant, request(owners[0]), form, timedHash, timed.revision, '', new Date(Date.now() + 60_000), async () => [], async () => undefined);
    await delay(3100);
    assert.equal((await repositories[0].getPublished(tenant, request(owners[0]), form)).availability, 'closed');
    assert.equal((await repositories[0].getDraft(tenant, request(owners[0]), form, timedHash, async () => undefined, async () => undefined)).version, timedDraft.version);
    await assert.rejects(runner(first)({ networkId: network, siteId: String(BigInt(site) + 1000000n), userId: owners[0] }, (client) => client.query('SELECT form_submission_availability($1,$2,$3)', [network, site, form])), (error: unknown) => (error as { code?: string }).code === '42501');
  } finally {
    if (form) await runner(admin)({ platformAdmin: true, networkId: network, siteId: site }, async (client) => { await client.query("UPDATE form SET status='archived' WHERE id=$1", [form]); });
    await Promise.all(clients.map((client) => client.end().catch(() => undefined)));
  }
});

async function authority(client: Client, identity: TransactionContext) {
  await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.is_network_admin',$2,true),set_config('app.is_site_admin',$3,true),set_config('app.network_id',$4,true),set_config('app.site_id',$5,true),set_config('app.user_id',$6,true)", [String(identity.platformAdmin ?? false), String(identity.networkAdmin ?? false), String(identity.siteAdmin ?? false), identity.networkId ?? '', identity.siteId ?? '', identity.userId ?? '']);
}
