import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdtemp, readFile, readdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from 'pg';
import { createFieldDefinition, createFieldGroupDefinition, fieldSubmissionProvenance, type FieldDefinition, type FieldType, type FieldValueKind } from '@platform/field';
import { applyMigrations, migrationVersion } from '../../../../tools/postgres-migrations.mjs';
import { DeliveryPayloadVault } from '../../core/channels/payload-vault.ts';

test('populated canonical 113 upgrades preserve first-save evidence and retire only unsent legacy Forms delivery', {
  skip: process.env.DATABASE_URL ? false : 'PostgreSQL is required for populated Forms upgrade acceptance.', timeout: 120_000,
}, async () => {
  const name = 'platform_acceptance_upgrade_' + randomUUID().replaceAll('-', '');
  const ownerURL = new URL(process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL!);
  const maintenanceURL = new URL(ownerURL); maintenanceURL.pathname = '/postgres';
  ownerURL.pathname = '/' + name;
  const options = { connectionTimeoutMillis: 5_000, statement_timeout: 30_000 };
  const maintenance = new Client({ ...options, connectionString: maintenanceURL.toString() });
  const owner = new Client({ ...options, connectionString: ownerURL.toString() });
  const canonical = fileURLToPath(new URL('../../../db/migrations/', import.meta.url));
  const temporaryRoot = await realpath(tmpdir());
  let oldMigrations: string | undefined; let created = false; let ownerConnected = false; let maintenanceConnected = false;
  try {
    oldMigrations = await mkdtemp(path.join(temporaryRoot, 'platform-forms-upgrade-'));
    assert.equal(path.dirname(await realpath(oldMigrations)), temporaryRoot);
    const files = (await readdir(canonical)).filter((file) => {
      const version = migrationVersion(file); return version !== undefined && version <= 113;
    });
    assert.ok(files.some((file) => migrationVersion(file) === 113));
    for (const file of files) {
      await copyFile(path.join(canonical, file), path.join(oldMigrations, file));
      assert.deepEqual(await readFile(path.join(oldMigrations, file)), await readFile(path.join(canonical, file)));
    }
    await maintenance.connect(); maintenanceConnected = true;
    assert.match(name, /^platform_acceptance_upgrade_[a-f0-9]{32}$/u);
    await maintenance.query('CREATE DATABASE "' + name + '"'); created = true;
    await owner.connect(); ownerConnected = true;
    assert.equal((await owner.query('SELECT current_database() AS name')).rows[0].name, name);
    await applyMigrations(owner, [oldMigrations]);
    assert.equal((await owner.query('SELECT MAX(version)::TEXT AS version FROM schema_migrations')).rows[0].version, '113');
    assert.equal((await owner.query("SELECT to_regclass('field_value_lock') AS locks,to_regclass('notification_source') AS sources")).rows[0].locks, null);
    await owner.query('BEGIN');
    await authority(owner, '', '', '', true);
    const id = async (sql: string, values: unknown[] = []) => {
      const result = await owner.query<{ id: string }>(sql, values); assert.equal(result.rows.length, 1); return result.rows[0]!.id;
    };
    const suffix = randomUUID();
    const network = await id("INSERT INTO networks(name) VALUES('Forms populated upgrade') RETURNING id::TEXT");
    const site = await id("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Upgrade',$2,true,'public') RETURNING id::TEXT", [network, 'https://upgrade-' + suffix + '.example.test']);
    const otherSite = await id("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Other upgrade',$2,false,'public') RETURNING id::TEXT", [network, 'https://upgrade-other-' + suffix + '.example.test']);
    const user = await id("INSERT INTO users(email,display_name) VALUES($1,'Upgrade owner') RETURNING id::TEXT", ['upgrade-' + suffix + '@example.test']);
    const other = await id("INSERT INTO users(email,display_name) VALUES($1,'Other upgrade owner') RETURNING id::TEXT", ['upgrade-other-' + suffix + '@example.test']);
    await owner.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,$2::BIGINT::TEXT,'member','active',NOW()),($1,$3,$3::BIGINT::TEXT,'member','active',NOW())", [network, user, other]);
    await authority(owner, user, network, site, true);
    const times = (await owner.query<{ created: Date; saved: Date }>("SELECT date_trunc('milliseconds',clock_timestamp()-INTERVAL '2 hours') AS created,date_trunc('milliseconds',clock_timestamp()-INTERVAL '1 hour') AS saved")).rows[0]!;
    const root = (context: string, schema: string, siteId?: string) => id("INSERT INTO field_groups(network_id,site_id,context_key,schema_key,group_key,label) VALUES($1,$2,$3,$4,$3,'Upgrade fields') RETURNING id::TEXT", [siteId ? network : null, siteId ?? null, context, schema]);
    const field = async (rootId: string, key: string, type: FieldType = 'text', kind: FieldValueKind = 'text', repeat = false): Promise<FieldDefinition> => {
      const fieldId = await id("INSERT INTO fields(field_group_id,root_group_id,field_key,label,field_type,value_kind,repeat_minimum_items,repeat_initial_items,repeat_maximum_items) VALUES($1,$1,$2,$2,$3,$4,$5,$6,$7) RETURNING id::TEXT",
        [rootId, key, type, kind, repeat ? 0 : null, repeat ? 1 : null, repeat ? 3 : null]);
      return { ...createFieldDefinition({ key, label: key, field_type: type, value_kind: kind,
        ...(repeat ? { repeat: { minimum_items: 0, initial_items: 1, maximum_items: 3 } } : {}) }), id: fieldId };
    };
    const profile = await field(await root('profile', 'default'), 'profile');
    const postField = await field(await root('post', 'page', site), 'post');
    const post = await id("INSERT INTO post(network_id,site_id,author_user_id,post_type,locale,title,slug) VALUES($1,$2,$3,'page','en','Upgrade',$4) RETURNING id::TEXT", [network, site, user, 'upgrade-' + suffix]);
    await owner.query("INSERT INTO user_data(user_id,record_type,field_id,value_kind,value_text,created_at,updated_at) VALUES($1,'field',$2,'text','Retained Profile',$3,$4)", [user, profile.id, times.created, times.saved]);
    await owner.query("INSERT INTO post_field_value(network_id,site_id,post_id,field_id,value_kind,value_text,created_at,updated_at) VALUES($1,$2,$3,$4,'text','Retained Post',$5,$6)", [network, site, post, postField.id, times.created, times.saved]);
    const formRoot = await root('form', 'upgrade', site);
    const definitions: FieldDefinition[] = [];
    for (const key of ['kept', 'empty', 'null', 'stale', 'changed', 'invalid']) definitions.push(await field(formRoot, key));
    definitions.push(await field(formRoot, 'repeated', 'text', 'text', true));
    definitions.push(await field(formRoot, 'zero', 'number', 'decimal'));
    definitions.push(await field(formRoot, 'false', 'toggle', 'boolean'));
    definitions.push(await field(formRoot, 'empty_array', 'checkbox', 'json'));
    const form = await id("INSERT INTO form(network_id,site_id,field_group_id,created_by_user_id,name,status) VALUES($1,$2,$3,$4,'Populated upgrade','published') RETURNING id::TEXT", [network, site, formRoot, user]);
    const foreignRoot = await root('form', 'other-upgrade', otherSite);
    const foreignField = await field(foreignRoot, 'foreign');
    const foreignForm = await id("INSERT INTO form(network_id,site_id,field_group_id,created_by_user_id,name,status) VALUES($1,$2,$3,$4,'Other populated upgrade','published') RETURNING id::TEXT", [network, otherSite, foreignRoot, other]);
    const definition = { context_key: 'form', schema_key: 'upgrade', revision: 'A'.repeat(43), groups: [createFieldGroupDefinition({ key: 'fields', label: 'Fields', fields: definitions })] };
    const provenance = fieldSubmissionProvenance(definition);
    const stale = JSON.parse(provenance.stale!); stale[0] = '999999999'; provenance.stale = JSON.stringify(stale);
    const changed = JSON.parse(provenance.changed!); changed[1] = 'email'; provenance.changed = JSON.stringify(changed);
    const occurrence = randomUUID();
    const answers = [
      { field_key: 'kept', occurrence_path: [], value: 'Retained draft' },
      { field_key: 'empty', occurrence_path: [], value: '' },
      { field_key: 'null', occurrence_path: [], value: null },
      { field_key: 'empty_array', occurrence_path: [], value: [] },
      { field_key: 'stale', occurrence_path: [], value: 'Old identity' },
      { field_key: 'changed', occurrence_path: [], value: 'Old type' },
      { field_key: 'invalid', occurrence_path: ['not-a-uuid'], value: 'Invalid occurrence' },
      { field_key: 'repeated', occurrence_path: [occurrence], value: 'Retained repeat' },
      { field_key: 'zero', occurrence_path: [], value: '0' },
      { field_key: 'false', occurrence_path: [], value: false },
      { field_key: 'foreign', occurrence_path: [], value: 'Foreign field' },
    ];
    const draft = async (label: string, formId: string, siteId: string, ownerId: string, values: unknown[], evidence: Record<string, string>, expired = false) => {
      const hash = createHash('sha256').update(suffix + label).digest();
      await owner.query("INSERT INTO form_draft(network_id,site_id,form_id,owner_user_id,draft_key_hash,draft_revision,version,draft_answers,draft_provenance,expires_at,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$6,$7::JSONB,$8::JSONB,clock_timestamp()+($9::TEXT)::INTERVAL,$10,$11)",
        [network, siteId, formId, ownerId, hash, 'A'.repeat(43), JSON.stringify(values), JSON.stringify(evidence), expired ? '-30 minutes' : '1 hour', times.created, times.saved]);
      return hash.toString('hex');
    };
    const retained = await draft('retained', form, site, user, answers, provenance);
    const expired = await draft('expired', form, site, user, [answers[0]], provenance, true);
    const missing = await draft('missing', form, site, user, [answers[0]], {});
    const foreignProvenance = fieldSubmissionProvenance({ ...definition, groups: [createFieldGroupDefinition({ key: 'fields', label: 'Fields', fields: [foreignField] })] });
    const foreign = await draft('foreign', foreignForm, otherSite, other, [{ field_key: 'foreign', occurrence_path: [], value: 'Other Site evidence' }], foreignProvenance);
    const submission = randomUUID();
    await owner.query("INSERT INTO form_submission_receipt(network_id,site_id,form_id,submission_key,owner_user_id,request_fingerprint,submitted_revision,confirmation,submitted_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8::JSONB,$9)",
      [network, site, form, submission, user, 'f'.repeat(64), 'A'.repeat(43), JSON.stringify({ type: 'message', message: 'Immutable accepted response' }), times.created]);
    await owner.query("INSERT INTO form_data(network_id,site_id,form_id,submission_key,field_id,submitted_by_user_id,value_kind,value_text,submitted_at) VALUES($1,$2,$3,$4,$5,$6,'text','Immutable accepted answer',$7)",
      [network, site, form, submission, definitions[0]!.id, user, times.created]);
    await owner.query('SELECT record_form_submission($1,$2,$3,$4,$5)', [network, site, form, submission, user]);
    const channel = await id("INSERT INTO channels(network_id,channel_key,channel_type,driver_key,name,status,priority) VALUES($1,'core.upgrade','mail','core.http-json','Upgrade','enabled',0) RETURNING id::TEXT", [network]);
    const vault = new DeliveryPayloadVault({ NOTIFICATION_PAYLOAD_CURRENT_KEY: 'upgrade', NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ upgrade: Buffer.alloc(32, 19).toString('base64url') }) });
    const notices: { id: string; label: string; retired: boolean; sealed: string; hash: string }[] = [];
    for (const [label, type, status] of [
      ['pending-form', 'forms.submission', 'pending'], ['sending-form', 'forms.webhook', 'sending'],
      ['sent-form', 'forms.submission', 'sent'], ['failed-form', 'forms.webhook', 'failed'], ['pending-core', 'core.upgrade', 'pending'],
    ]) {
      const requestHash = createHash('sha256').update(suffix + label).digest('hex');
      const notice = await id("INSERT INTO notifications(network_id,site_id,channel_id,recipient_address,notification_type,title,body,visibility,sensitive,idempotency_key,request_hash,delivery_status,next_attempt_at,last_attempt_at,attempt_count,sent_at,failed_at,delivery_lease_token,delivery_lease_expires_at,created_at) VALUES($1,$2,$3,'upgrade@example.test',$4,'Sensitive notification','Sensitive notification content was redacted.','delivery_only',true,$5,$6,$7::VARCHAR,CASE WHEN $7::VARCHAR='pending' THEN clock_timestamp() END,CASE WHEN $7::VARCHAR<>'pending' THEN $8::TIMESTAMPTZ END,CASE WHEN $7::VARCHAR='pending' THEN 0 ELSE 1 END,CASE WHEN $7::VARCHAR='sent' THEN $8::TIMESTAMPTZ END,CASE WHEN $7::VARCHAR='failed' THEN $8::TIMESTAMPTZ END,CASE WHEN $7::VARCHAR='sending' THEN $9::UUID END,CASE WHEN $7::VARCHAR='sending' THEN clock_timestamp()+INTERVAL '30 seconds' END,$10) RETURNING id::TEXT",
        [network, site, channel, type, 'upgrade.' + suffix + '.' + label, requestHash, status, times.saved, randomUUID(), times.created]);
      const sealed = vault.seal({ id: notice, networkId: network, siteId: site, channelId: channel, requestHash }, {
        channel: { id: channel, networkId: network, effectiveNetworkId: network, channelKey: 'core.upgrade', type: 'mail', driverKey: 'core.http-json', metadata: {}, revision: '1' },
        message: { type: 'mail', to: 'upgrade@example.test', subject: 'Legacy private subject', body: 'Legacy private answer' },
      });
      assert.ok(!sealed.includes('Legacy private answer'));
      await owner.query("INSERT INTO notification_meta(network_id,notification_id,meta_key,value_kind,value_text) VALUES($1,$2,'delivery_payload','text',$3),($1,$2,'audit_note','text','Retain unrelated metadata')", [network, notice, sealed]);
      notices.push({ id: notice, label, retired: type.startsWith('forms.') && ['pending', 'sending'].includes(status), sealed, hash: requestHash });
    }
    const read = async (table: string) => (await owner.query('SELECT to_jsonb(value) AS value FROM ' + table + ' value ORDER BY to_jsonb(value)::TEXT')).rows.map((row) => row.value);
    const snapshots = { profile: await read('user_data'), post: await read('post_field_value'), drafts: await read('form_draft'), receipt: await read('form_submission_receipt'), answers: await read('form_data'), lifecycle: await read('form_submission_lifecycle'), audit: await read('form_submission_audit') };
    for (const key of ['receipt', 'answers', 'lifecycle', 'audit'] as const) assert.equal(snapshots[key].length, 1);
    const notificationBefore = new Map((await owner.query('SELECT id::TEXT,to_jsonb(value) AS value FROM notifications value')).rows.map((row) => [row.id, row.value]));
    await owner.query('COMMIT');
    await applyMigrations(owner, [canonical]);
    assert.deepEqual((await owner.query('SELECT version::TEXT FROM schema_migrations WHERE version BETWEEN 114 AND 115 ORDER BY version')).rows, [{ version: '114' }, { version: '115' }]);
    assert.deepEqual(await read('user_data'), snapshots.profile);
    assert.deepEqual(await read('post_field_value'), snapshots.post);
    assert.deepEqual(await read('form_draft'), snapshots.drafts);
    assert.deepEqual(await read('form_submission_receipt'), snapshots.receipt);
    assert.deepEqual(await read('form_data'), snapshots.answers);
    assert.deepEqual(await read('form_submission_lifecycle'), snapshots.lifecycle);
    assert.deepEqual(await read('form_submission_audit'), snapshots.audit);
    const markers = (await owner.query<{ context_key: string; resource_key: string; network_id: string; site_id: string; field_id: string; occurrence_path: string[]; first_saved_at: Date }>('SELECT context_key,resource_key,network_id::TEXT,site_id::TEXT,field_id::TEXT,occurrence_path,first_saved_at FROM field_value_lock ORDER BY context_key,resource_key,field_id,occurrence_path')).rows;
    assert.equal(markers.length, 7);
    for (const context of ['profile', 'post']) assert.equal(markers.find((marker) => marker.context_key === context)?.first_saved_at.toISOString(), times.created.toISOString());
    const retainedMarkers = markers.filter((marker) => marker.resource_key === retained);
    assert.deepEqual(new Set(retainedMarkers.map((marker) => marker.field_id)), new Set(definitions.filter((field) => ['kept', 'repeated', 'zero', 'false'].includes(field.key)).map((field) => field.id)));
    assert.ok(retainedMarkers.every((marker) => marker.first_saved_at.toISOString() === times.saved.toISOString() && marker.network_id === network && marker.site_id === site));
    assert.deepEqual(retainedMarkers.find((marker) => marker.field_id === definitions.find((field) => field.key === 'repeated')!.id)?.occurrence_path, [occurrence]);
    assert.ok(!markers.some((marker) => [expired, missing].includes(marker.resource_key)));
    assert.equal(markers.find((marker) => marker.resource_key === foreign)?.site_id, otherSite);
    for (const notice of notices) {
      const after = (await owner.query('SELECT to_jsonb(value) AS value FROM notifications value WHERE id=$1', [notice.id])).rows[0].value;
      const before = notificationBefore.get(notice.id);
      const payload = (await owner.query("SELECT value_text FROM notification_meta WHERE notification_id=$1 AND meta_key='delivery_payload'", [notice.id])).rows;
      assert.equal((await owner.query("SELECT value_text FROM notification_meta WHERE notification_id=$1 AND meta_key='audit_note'", [notice.id])).rows[0].value_text, 'Retain unrelated metadata');
      if (notice.retired) {
        assert.equal(after.delivery_status, 'failed'); assert.equal(payload.length, 0);
        assert.equal(after.next_attempt_at, null); assert.equal(after.delivery_lease_token, null); assert.equal(after.delivery_lease_expires_at, null);
        assert.ok(after.failed_at && after.last_attempt_at && after.attempt_count >= 1);
        const mutable = new Set(['delivery_status', 'failed_at', 'last_attempt_at', 'next_attempt_at', 'attempt_count', 'delivery_lease_token', 'delivery_lease_expires_at', 'sent_at', 'delivered_at', 'updated_at']);
        const immutable = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).filter(([key]) => !mutable.has(key)));
        assert.deepEqual(immutable(after), immutable(before));
      } else {
        assert.deepEqual(after, before); assert.equal(payload[0]?.value_text, notice.sealed);
        assert.equal(vault.open({ id: notice.id, networkId: network, siteId: site, channelId: channel, requestHash: notice.hash }, payload[0]!.value_text).message.body, 'Legacy private answer');
      }
    }
    assert.equal((await owner.query('SELECT COUNT(*)::INTEGER AS total FROM notification_source')).rows[0].total, 0);
    await owner.query('BEGIN'); await owner.query('SET LOCAL ROLE app_runtime');
    await authority(owner, user, network, site);
    assert.equal((await owner.query('SELECT COUNT(*)::INTEGER AS total FROM field_value_lock')).rows[0].total, 6);
    await authority(owner, other, network, otherSite);
    assert.equal((await owner.query('SELECT COUNT(*)::INTEGER AS total FROM field_value_lock')).rows[0].total, 1);
    await owner.query('ROLLBACK');
  } finally {
    try {
      if (ownerConnected) await owner.query('ROLLBACK').catch(() => undefined);
      await owner.end();
      if (created) {
        assert.match(name, /^platform_acceptance_upgrade_[a-f0-9]{32}$/u);
        assert.equal(ownerURL.pathname, '/' + name);
        for (let attempt = 0; ; attempt++) {
          const active = await maintenance.query('SELECT COUNT(*)::INTEGER AS total FROM pg_stat_activity WHERE datname=$1', [name]);
          if (active.rows[0].total === 0) break;
          if (attempt === 49) throw new Error('Populated upgrade database connections did not close');
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        await maintenance.query('DROP DATABASE "' + name + '"'); created = false;
      }
    } finally {
      try { if (maintenanceConnected) await maintenance.end(); }
      finally {
        if (oldMigrations) {
          const resolved = await realpath(oldMigrations);
          assert.equal(path.dirname(resolved), temporaryRoot);
          assert.ok(path.basename(resolved).startsWith('platform-forms-upgrade-'));
          await rm(resolved, { recursive: true, force: true });
        }
      }
    }
  }
});

async function authority(client: Client, user: string, network: string, site: string, admin = false) {
  await client.query("SELECT set_config('app.user_id',$1,true),set_config('app.network_id',$2,true),set_config('app.site_id',$3,true),set_config('app.is_platform_admin',$4,true),set_config('app.is_network_admin','false',true),set_config('app.is_site_admin','false',true),set_config('app.notification_delivery','true',true)", [user, network, site, String(admin)]);
}
