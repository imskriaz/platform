import assert from 'node:assert/strict';
import test from 'node:test';
import {Client,type PoolClient} from 'pg';
import {randomBytes,randomUUID} from 'node:crypto';
import {parsePluginManifest} from '@platform/extensions';
import {NotificationDeliveryService} from '../channels/service.ts';
import {NotificationDeliveryRepository} from '../channels/repository.ts';
import {PluginBoundedHostServices} from './application-host-services.ts';
import {applicationManifest} from './application-test-fixture.mts';
import type {AdminRequestContext} from '../admin-control/types.ts';
test('restricted SDK notification reservations retain inbox replay identity and atomically roll back encrypted outbox effects',{
  skip:process.env.DATABASE_URL?false:'DATABASE_URL required for Plugin host service acceptance',timeout:30000,
},async()=>{
  const client=new Client({connectionString:process.env.MIGRATION_DATABASE_URL??process.env.DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:5000,lock_timeout:1000});
  const environment={NOTIFICATION_PAYLOAD_CURRENT_KEY:'fixture',NOTIFICATION_PAYLOAD_KEYS:JSON.stringify({fixture:randomBytes(32).toString('base64url')}),NOTIFICATION_OUTBOX_ACTIVE_CAPACITY:'1'};
  const source=structuredClone(applicationManifest) as any;
  source.runtime.services.push('plugin.notifications.enqueue');source.runtime.hostPermissions=[{service:'plugin.notifications.enqueue',capabilityKey:'text-analysis.analysis',action:'analyze'}];
  source.runtime.notifications=[{key:'text-analysis.complete',subjectMessage:'Complete',bodyMessage:'Work complete'}];source.runtime.messages.push('Complete','Work complete');
  const manifest=parsePluginManifest(source);
  await client.connect();
  try{
    await client.query('BEGIN');await client.query('SET LOCAL ROLE app_runtime');await client.query("SELECT set_config('app.is_platform_admin','true',true)");
    const suffix=randomUUID().replaceAll('-','');
    const network=(await client.query<{id:string}>("INSERT INTO networks(name) VALUES ('Plugin host acceptance') RETURNING id::TEXT")).rows[0]!.id;
    const site=(await client.query<{id:string}>("INSERT INTO sites(network_id,name,url,is_primary) VALUES ($1::BIGINT,'Plugin host acceptance',$2,true) RETURNING id::TEXT",[network,`https://host-${suffix}.example.test`])).rows[0]!.id;
    const user=(await client.query<{id:string}>("INSERT INTO users(email,display_name) VALUES ($1,'Host requester') RETURNING id::TEXT",[`host-${suffix}@example.test`])).rows[0]!.id;
    await client.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES ($1::BIGINT,$2::BIGINT,$3,'member','active',NOW())",[network,user,`host-${suffix}`]);
    await client.query("INSERT INTO channels(network_id,channel_key,channel_type,driver_key,name,status,priority) VALUES ($1::BIGINT,'in_app','in_app','core.http-json','In-app fixture','enabled',0)",[network]);
    const media=(await client.query<{id:string}>("INSERT INTO assets(network_id,site_id,uploaded_by_user_id,object_key,file_name,mime_type,size_bytes,checksum_sha256,storage_state) VALUES ($1::BIGINT,$2::BIGINT,$3::BIGINT,$4,'fixture.png','image/png',123,$5,'ready') RETURNING id::TEXT",[network,site,user,`host/${suffix}`,'a'.repeat(64)])).rows[0]!.id;
    await client.query("SELECT set_config('app.is_platform_admin','false',true),set_config('app.notification_delivery','true',true),set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),set_config('app.user_id',$3,true)",[network,site,user]);
    const context={tenant:{network_id:network,site_id:site},actor:{userId:user}} as AdminRequestContext;
    const repository=new NotificationDeliveryRepository(async(_network,operation)=>operation(client as unknown as PoolClient),environment);
    const delivery=new NotificationDeliveryService(repository,undefined,environment);
    const services=new PluginBoundedHostServices(undefined,undefined,delivery,async(_client,_manifest,_context,message)=>message);
    const visible=await services.call(client as unknown as PoolClient,manifest,context,'1','plugin.media.get',{id:media}) as {item:Record<string,unknown>|null};
    assert.equal(visible.item?.content_url,`/api/v1/assets/${media}/content`);assert.equal(visible.item&&'object_key' in visible.item,false);
    await client.query('SAVEPOINT unrelated_site');await client.query("SELECT set_config('app.site_id','',true)");
    assert.deepEqual(await services.call(client as unknown as PoolClient,manifest,context,'1','plugin.media.get',{id:media}),{item:null});
    await client.query('ROLLBACK TO SAVEPOINT unrelated_site');await client.query('RELEASE SAVEPOINT unrelated_site');
    const call=(command:string)=>services.call(client as unknown as PoolClient,manifest,context,'1','plugin.notifications.enqueue',{key:'text-analysis.complete',deduplicationKey:command},'invocation');
    await client.query('SAVEPOINT aborted_effect');await call('rollback');await client.query('ROLLBACK TO SAVEPOINT aborted_effect');await client.query('RELEASE SAVEPOINT aborted_effect');
    assert.equal((await client.query('SELECT id FROM notifications WHERE network_id=$1::BIGINT',[network])).rows.length,0);
    assert.equal((await client.query('SELECT id FROM notification_meta WHERE network_id=$1::BIGINT',[network])).rows.length,0);
    const first=await call('one') as {notification_id:string;deduplicated:boolean};assert.equal(first.deduplicated,false);
    assert.deepEqual(await call('one'),{notification_id:first.notification_id,deduplicated:true});
    await client.query('SAVEPOINT full_outbox');await assert.rejects(call('two'),/capacity|busy|full|unavailable/u);await client.query('ROLLBACK TO SAVEPOINT full_outbox');await client.query('RELEASE SAVEPOINT full_outbox');
    assert.equal((await client.query('SELECT id FROM notifications WHERE network_id=$1::BIGINT',[network])).rows.length,1);
    await client.query("UPDATE notifications SET delivery_status='failed',failed_at=clock_timestamp(),attempt_count=1,last_attempt_at=clock_timestamp(),next_attempt_at=NULL WHERE id=$1::BIGINT",[first.notification_id]);
    await repository.cleanupTerminal(network,16);
    assert.deepEqual(await call('one'),{notification_id:first.notification_id,deduplicated:true});
    assert.equal((await client.query('SELECT id FROM notification_meta WHERE network_id=$1::BIGINT',[network])).rows.length,0);
    await client.query("SELECT set_config('app.notification_delivery','false',true),set_config('app.user_id','',true)");
    assert.equal((await client.query('SELECT id FROM notifications WHERE network_id=$1::BIGINT',[network])).rows.length,0);
  }finally{await client.query('ROLLBACK');await client.end();}
});
