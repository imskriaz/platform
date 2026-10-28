import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Client, PoolClient } from 'pg';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import { PostgreSQLFieldValueLocks } from '../../core/field/value-locks.ts';
import { PublishedPostRepository } from '../../core/posts/repository.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';

test('populated first-save and Forms delivery source plans stay selective under runtime RLS', {
  skip: process.env.DATABASE_URL ? false : 'PostgreSQL is required for Forms query-plan acceptance.', timeout: 45_000,
}, async () => {
  const fixture = await openPostgreSQLTestDatabase();
  const client = fixture.runtime;
  const suffix = randomUUID();
  let network = ''; let user = '';
  const scopes: { site: string; form: string; field: string }[] = [];
  const posts: { id: string; site_id: string; visibility: string }[] = [];
  try {
    await fixture.ownerFixture(async (owner) => {
      await authority(owner, '', '', '', true);
      const id = async (sql: string, values: unknown[] = []) => (await owner.query<{ id: string }>(sql, values)).rows[0]!.id;
      network = await id("INSERT INTO networks(name) VALUES('Field source plans') RETURNING id::TEXT");
      user = await id("INSERT INTO users(email,display_name) VALUES($1,'Plan owner') RETURNING id::TEXT", ['plans-' + suffix + '@example.test']);
      await owner.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,$2::BIGINT::TEXT,'member','active',NOW())", [network, user]);
      const channel = await id("INSERT INTO channels(network_id,channel_key,channel_type,driver_key,name,status) VALUES($1,'core.plans','mail','core.http-json','Plans','enabled') RETURNING id::TEXT", [network]);
      for (const label of ['current', 'foreign']) {
        const site = await id("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,$2,$3,$4,'public') RETURNING id::TEXT", [network, label, 'https://plans-' + label + '-' + suffix + '.example.test', label === 'current']);
        await authority(owner, user, network, site, true);
        const root = await id("INSERT INTO field_groups(network_id,site_id,context_key,schema_key,group_key,label) VALUES($1,$2,'form','plans','plans','Plans') RETURNING id::TEXT", [network, site]);
        const field = await id("INSERT INTO fields(field_group_id,root_group_id,field_key,label,field_type,value_kind,repeat_minimum_items,repeat_initial_items,repeat_maximum_items) VALUES($1,$1,'name','Name','text','text',0,1,4) RETURNING id::TEXT", [root]);
        const form = await id("INSERT INTO form(network_id,site_id,field_group_id,created_by_user_id,name,status) VALUES($1,$2,$3,$4,'Plans','published') RETURNING id::TEXT", [network, site, root, user]);
        scopes.push({ site, form, field });
        await owner.query(`INSERT INTO form_draft(network_id,site_id,form_id,owner_user_id,draft_key_hash,draft_revision,version,draft_answers,expires_at)
          SELECT $1::BIGINT,$2::BIGINT,$3::BIGINT,$4::BIGINT,decode(repeat(md5($2::TEXT||':'||item::TEXT),2),'hex'),repeat('A',43),repeat('A',43),'[]'::JSONB,clock_timestamp()+INTERVAL '1 hour'
          FROM generate_series(1,1000) item`, [network, site, form, user]);
        await owner.query(`INSERT INTO field_value_lock(context_key,resource_key,network_id,site_id,owner_user_id,field_id,occurrence_path)
          SELECT 'form_draft',encode(draft.draft_key_hash,'hex'),draft.network_id,draft.site_id,draft.owner_user_id,$3,ARRAY[md5(item::TEXT)::UUID]
          FROM form_draft draft CROSS JOIN generate_series(1,4) item WHERE draft.network_id=$1 AND draft.site_id=$2`, [network, site, field]);
        await owner.query(`INSERT INTO notifications(network_id,site_id,channel_id,recipient_address,notification_type,title,body,visibility,sensitive,idempotency_key,request_hash,next_attempt_at)
          SELECT $1::BIGINT,$2::BIGINT,$3::BIGINT,'plans@example.test','forms.submission','Sensitive notification','Sensitive notification content was redacted.','delivery_only',true,
            'plans.'||$2::TEXT||'.'||item::TEXT,repeat('f',64),clock_timestamp() FROM generate_series(1,2000) item`, [network, site, channel]);
        await owner.query(`INSERT INTO notification_source(notification_id,network_id,site_id,owner_key,resource_id,event_id)
          SELECT id,network_id,site_id,'forms',$3::TEXT,md5(split_part(idempotency_key,'.',3))::UUID::TEXT
          FROM notifications WHERE network_id=$1 AND site_id=$2`, [network, site, form]);
        // SQL-only opaque fixtures are never decrypted or sent to a driver.
        await owner.query(`INSERT INTO notification_meta(network_id,notification_id,meta_key,value_kind,value_text)
          SELECT network_id,id,key,'text','opaque plan fixture' FROM notifications CROSS JOIN (VALUES('delivery_payload'),('audit_note')) keys(key)
          WHERE network_id=$1 AND site_id=$2`, [network, site]);
        await owner.query(`INSERT INTO form_submission_lifecycle(network_id,site_id,form_id,submission_key,submitted_at,submitted_by_user_id)
          SELECT $1::BIGINT,$2::BIGINT,$3::BIGINT,md5(item::TEXT)::UUID,clock_timestamp()-CASE WHEN item=2 THEN INTERVAL '2 days' ELSE INTERVAL '1 hour' END,$4
          FROM generate_series(1,2000) item`, [network, site, form, user]);
        await owner.query("INSERT INTO form_meta(network_id,site_id,form_id,meta_key,value_kind,value_integer) VALUES($1,$2,$3,'retention_days','integer',1)", [network, site, form]);
        posts.push(...(await owner.query<{ id: string; site_id: string; visibility: string }>(`INSERT INTO post(network_id,site_id,author_user_id,post_type,locale,title,slug,body_markdown,status,visibility,published_at)
          SELECT $1::BIGINT,$2::BIGINT,$3::BIGINT,'page','en','Reference '||item::TEXT,'reference-'||item::TEXT,repeat('bodyneedle ',2000),'published',
            CASE WHEN item=16 THEN 'private' ELSE 'public' END,clock_timestamp()-INTERVAL '1 minute' FROM generate_series(1,16) item
          RETURNING id::TEXT,site_id::TEXT,visibility`, [network, site, user])).rows);
      }
      for (const table of ['field_value_lock', 'notification_source', 'notification_meta', 'notifications', 'form_submission_lifecycle', 'form_meta', 'post']) await owner.query('ANALYZE ' + table);
      assert.equal((await owner.query('SELECT COUNT(*)::INTEGER AS total FROM field_value_lock')).rows[0].total, 8000);
      assert.equal((await owner.query('SELECT COUNT(*)::INTEGER AS total FROM notification_source')).rows[0].total, 4000);
    });
    await authority(client, user, network, scopes[0]!.site);
    assert.equal((await client.query('SELECT current_user AS role')).rows[0].role, 'app_runtime');
    const current = scopes[0]!;
    const resource = createHash('md5').update(current.site + ':1').digest('hex').repeat(2);
    const locks = new PostgreSQLFieldValueLocks();
    const captured: { sql: string; values: unknown[] }[] = [];
    const observed = { query: async (sql: string, values: unknown[] = []) => {
      captured.push({ sql, values }); return client.query(sql, values);
    } } as unknown as PoolClient;
    const owner = { context: 'form_draft' as const, resourceKey: resource, userId: user, networkId: network, siteId: current.site };
    assert.equal(Object.keys((await locks.snapshot(observed, owner, [])).first_saved).length, 4);
    const snapshot = captured.at(-1)!;
    await plan(client, snapshot.sql, snapshot.values, ['field_value_lock_pkey'], 4);
    await client.query('SAVEPOINT erase_plan');
    await locks.erase(observed, owner);
    const deletion = captured.at(-1)!;
    await client.query('ROLLBACK TO SAVEPOINT erase_plan');
    await plan(client, deletion.sql, deletion.values, ['field_value_lock_pkey'], 4);
    await client.query('ROLLBACK TO SAVEPOINT erase_plan'); await client.query('RELEASE SAVEPOINT erase_plan');
    const foreign = scopes[1]!;
    assert.equal((await client.query('SELECT field_id FROM field_value_lock WHERE context_key=$1 AND resource_key=$2 AND network_id=$3 AND site_id=$4', ['form_draft', createHash('md5').update(foreign.site + ':1').digest('hex').repeat(2), network, foreign.site])).rowCount, 0);

    const statements: { text: string; values: unknown[] }[] = [];
    const repository = new PublishedPostRepository(async (context, operation) => {
      assert.deepEqual(context, { networkId: network, siteId: current.site });
      return operation({ query: async (query: typeof statements[number]) => { statements.push(query); return client.query(query); } } as unknown as PoolClient);
    });
    const url = 'https://plans-current-' + suffix + '.example.test';
    const tenant: TenantContext = { network_id: network, network_name: 'Plans', site_id: current.site, site_name: 'Plans', site_icon_url: null,
      url, scope: 'site', status: 'public', origin: url, path_prefix: '/' };
    const selected = posts.find((post) => post.site_id === current.site && post.visibility === 'public')!;
    const references = await repository.listPublishedReferences(tenant, { limit: 1, post_id: selected.id, search: 'bodyneedle' }, ['page']);
    assert.equal(references[0]?.id, selected.id);
    assert.deepEqual(Object.keys(references[0]!).sort(), ['id', 'post_type', 'slug', 'title']);
    const referenceQuery = statements.at(-1)!;
    await plan(client, referenceQuery.text, referenceQuery.values, [], 1);
    for (const inaccessible of [posts.find((post) => post.site_id === current.site && post.visibility === 'private')!, posts.find((post) => post.site_id === foreign.site)!]) {
      assert.deepEqual(await repository.listPublishedReferences(tenant, { limit: 1, post_id: inaccessible.id }, ['page']), []);
    }

    await authority(client, user, network, current.site, false, true);
    const event = createHash('md5').update('1').digest('hex');
    const eventId = [event.slice(0, 8), event.slice(8, 12), event.slice(12, 16), event.slice(16, 20), event.slice(20)].join('-');
    const values = [network, current.site, current.form, eventId];
    await plan(client, `SELECT notification_id FROM notification_source WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT
      AND owner_key='forms' AND resource_id=$3::TEXT AND event_id=$4::TEXT`, values, ['notification_source_event_idx'], 1);
    await plan(client, `SELECT meta.id FROM notification_meta meta JOIN notification_source source ON source.notification_id=meta.notification_id AND source.network_id=meta.network_id
      WHERE source.network_id=$1::BIGINT AND source.site_id=$2::BIGINT AND source.owner_key='forms' AND source.resource_id=$3::TEXT
        AND source.event_id=$4::TEXT AND meta.meta_key='delivery_payload'`, values, ['notification_source_event_idx', 'notification_meta_key_unique'], 1);
    const active = `SELECT EXISTS (SELECT 1 FROM form_submission_lifecycle response
      WHERE response.network_id=$1::BIGINT AND response.site_id=$2::BIGINT AND response.form_id=$3::BIGINT AND response.submission_key=$4::UUID AND response.state='active'
        AND NOT EXISTS (SELECT 1 FROM form_meta policy WHERE policy.network_id=response.network_id AND policy.site_id=response.site_id AND policy.form_id=response.form_id
          AND policy.meta_key='retention_days' AND policy.value_kind='integer' AND response.submitted_at <= clock_timestamp()-policy.value_integer*INTERVAL '1 day')) AS active`;
    await plan(client, active, values, ['form_submission_lifecycle_pkey'], 1);
    assert.equal((await client.query(active, values)).rows[0].active, true);
    const expired = createHash('md5').update('2').digest('hex');
    const expiredId = [expired.slice(0, 8), expired.slice(8, 12), expired.slice(12, 16), expired.slice(16, 20), expired.slice(20)].join('-');
    assert.equal((await client.query(active, [...values.slice(0, 3), expiredId])).rows[0].active, false);
    await authority(client, user, network, current.site);
    assert.equal((await client.query('SELECT notification_id FROM notification_source WHERE network_id=$1 AND site_id=$2', [network, current.site])).rowCount, 0, 'Member authority cannot inspect private delivery source associations.');
    await client.query('ROLLBACK');
  } finally { await client.query('ROLLBACK').catch(() => undefined); await fixture.close(); }
});

async function authority(client: Client, user: string, network: string, site: string, admin = false, delivery = false) {
  await client.query(`SELECT set_config('app.user_id',$1,true),set_config('app.network_id',$2,true),set_config('app.site_id',$3,true),
    set_config('app.is_platform_admin',$4,true),set_config('app.is_network_admin','false',true),set_config('app.is_site_admin','false',true),
    set_config('app.notification_delivery',$5,true),set_config('app.task_worker',$5,true)`, [user, network, site, String(admin), String(delivery)]);
}

async function plan(client: Client, sql: string, values: unknown[], indexes: string[], bound: number) {
  const report = (await client.query('EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ' + sql, values)).rows[0]?.['QUERY PLAN']?.[0];
  assert.ok(report?.Plan, 'The authoritative lookup must return an executed plan.');
  const nodes: Record<string, unknown>[] = [];
  const visit = (node: Record<string, unknown>): void => { nodes.push(node); if (Array.isArray(node.Plans)) for (const child of node.Plans) visit(child); };
  visit(report.Plan);
  for (const index of indexes) assert.ok(nodes.some((node) => node['Index Name'] === index), 'Lookup must use ' + index);
  const privateRelations = new Set(['field_value_lock', 'notification_source', 'notification_meta', 'form_submission_lifecycle']);
  for (const node of nodes) {
    assert.notEqual(node['Sort Space Type'], 'Disk');
    assert.equal(Number(node['Temp Read Blocks'] ?? 0) + Number(node['Temp Written Blocks'] ?? 0), 0, 'Selective lookup must not spill.');
    if (privateRelations.has(String(node['Relation Name']))) {
      assert.notEqual(node['Node Type'], 'Seq Scan', 'Private relations require indexed selective access.');
      assert.ok((Number(node['Actual Rows'] ?? 0) + Number(node['Rows Removed by Filter'] ?? 0)) * Number(node['Actual Loops'] ?? 0) <= bound,
        'Lookup must inspect only its bounded owner/event rows.');
    }
  }
  assert.ok(Number(report.Plan['Actual Rows'] ?? 0) <= bound);
}
