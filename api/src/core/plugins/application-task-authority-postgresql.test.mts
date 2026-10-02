import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';

test('restricted Plugin queue authority rejects NULL shapes and requester deletion never grants scheduled identity', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL required for Task authority acceptance', timeout:30_000,
}, async()=>{
  const client=new Client({connectionString:process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:5000,lock_timeout:1000});
  await client.connect();
  try {
    await client.query('BEGIN'); await client.query('SET LOCAL ROLE app_runtime');
    await client.query("SELECT set_config('app.is_platform_admin','true',true),set_config('app.task_worker','true',true),set_config('app.task_producer','true',true),set_config('app.task_active_capacity','100000',true),set_config('app.task_stored_capacity','1000000',true)");
    const suffix=randomUUID().replaceAll('-','');
    const user=(await client.query<{id:string}>("INSERT INTO users(email,display_name) VALUES ($1,'Task authority') RETURNING id::TEXT",[`task-${suffix}@example.test`])).rows[0]!.id;
    const network=(await client.query<{id:string}>("INSERT INTO networks(name) VALUES ('Task authority') RETURNING id::TEXT")).rows[0]!.id;
    const site=(await client.query<{id:string}>("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES ($1::BIGINT,'Task authority',$2,true,'public') RETURNING id::TEXT",[network,`https://task-${suffix}.example.test`])).rows[0]!.id;
    await client.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES ($1::BIGINT,$2::BIGINT,$3,'network_admin','active',NOW())",[network,user,`task-${suffix}`]);
    await client.query("SELECT set_config('app.user_id',$1,true),set_config('app.network_id',$2,true),set_config('app.site_id',$3,true)",[user,network,site]);
    assert.deepEqual((await client.query('SELECT * FROM lock_current_requester($1::BIGINT,$2::BIGINT,$3::BIGINT)',[user,network,site])).rows,[{platform_admin:false,network_admin:true}]);
    await client.query("SELECT set_config('app.site_id','',true)");
    assert.deepEqual((await client.query('SELECT * FROM lock_current_requester($1::BIGINT,$2::BIGINT,NULL)',[user,network])).rows,[{platform_admin:false,network_admin:true}]);
    await client.query("SELECT set_config('app.network_id','',true)");
    assert.equal((await client.query('SELECT * FROM lock_current_requester($1::BIGINT,NULL,NULL)',[user])).rows.length,0);
    await client.query("UPDATE users SET is_platform_admin=true WHERE id=$1::BIGINT",[user]);
    assert.deepEqual((await client.query('SELECT * FROM lock_current_requester($1::BIGINT,NULL,NULL)',[user])).rows,[{platform_admin:true,network_admin:false}]);
    for(const [guc,value,candidateNetwork,candidateSite]of [['app.network_id',network,null,null],['app.network_id','spoof',null,null],['app.network_id','9223372036854775808',null,null],['app.site_id',site,null,site]]as const){
      await client.query('SAVEPOINT spoofed_scope');await client.query('SELECT set_config($1,$2,true)',[guc,value]);
      await assert.rejects(client.query('SELECT * FROM lock_current_requester($1::BIGINT,$2::BIGINT,$3::BIGINT)',[user,candidateNetwork,candidateSite]),(error:unknown)=>(error as {code?:string}).code==='42501');
      await client.query('ROLLBACK TO SAVEPOINT spoofed_scope');await client.query('RELEASE SAVEPOINT spoofed_scope');
    }
    await client.query("UPDATE users SET is_platform_admin=false WHERE id=$1::BIGINT",[user]);
    await client.query("SELECT set_config('app.network_id',$1,true),set_config('app.site_id',$2,true)",[network,site]);
    const concurrent=new Client({connectionString:process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:3000,lock_timeout:250});
    await concurrent.connect();
    try {
      await concurrent.query('BEGIN');await concurrent.query('SET LOCAL ROLE app_runtime');
      await concurrent.query("SELECT set_config('app.is_platform_admin','true',true)");
      // A statement with no matching rows still enters the policy mutation
      // fence. Revocation cannot commit while a checked effect holds its lock.
      await assert.rejects(concurrent.query('UPDATE roles SET updated_at=updated_at WHERE false'),(error:unknown)=>(error as {code?:string}).code==='55P03');
      await concurrent.query('ROLLBACK');
      await concurrent.query('BEGIN');
      assert.equal((await concurrent.query<{acquired:boolean}>("SELECT pg_try_advisory_xact_lock(hashtextextended('plugin-task-requester:' || $1,0)) AS acquired",[user])).rows[0]!.acquired,false);
    }finally{await concurrent.query('ROLLBACK');await concurrent.end();}
    await client.query("UPDATE user_data SET status='blocked' WHERE network_id=$1::BIGINT AND user_id=$2::BIGINT AND record_type='membership'",[network,user]);
    assert.equal((await client.query('SELECT * FROM lock_current_requester($1::BIGINT,$2::BIGINT,$3::BIGINT)',[user,network,site])).rows.length,0);
    await client.query("UPDATE users SET is_platform_admin=true WHERE id=$1::BIGINT",[user]);
    assert.deepEqual((await client.query('SELECT * FROM lock_current_requester($1::BIGINT,$2::BIGINT,$3::BIGINT)',[user,network,site])).rows,[{platform_admin:true,network_admin:false}]);
    await client.query("UPDATE users SET status='blocked' WHERE id=$1::BIGINT",[user]);
    assert.equal((await client.query('SELECT * FROM lock_current_requester($1::BIGINT,$2::BIGINT,$3::BIGINT)',[user,network,site])).rows.length,0);
    await client.query("UPDATE users SET status='active' WHERE id=$1::BIGINT",[user]);
    const base=`INSERT INTO background_tasks(task_type,plugin_origin,plugin_owner_key,plugin_version,plugin_generation,plugin_task_key,plugin_requester_user_id) VALUES ('plugins.dispatch',$1,$2,$3,$4,$5,$6)`;
    for(const values of [[null,null,null,null,null,null],['requester','test-owner','1.0.0','1','test-owner.verify',null],['scheduled',null,'1.0.0','1','test-owner.verify',null],['scheduled','test-owner','1.0.0',null,'test-owner.verify',null],['scheduled','test-owner','1.0.0','1','other.verify',null]]){
      await client.query('SAVEPOINT invalid_authority');
      await assert.rejects(client.query(base,values),(error:unknown)=>(error as {code?:string}).code==='23514');
      await client.query('ROLLBACK TO SAVEPOINT invalid_authority'); await client.query('RELEASE SAVEPOINT invalid_authority');
    }
    const inserted=await client.query<{id:string}>(`${base} RETURNING id::TEXT`,['requester','test-owner','1.0.0','1','test-owner.verify',user]);
    await client.query('DELETE FROM users WHERE id=$1::BIGINT',[user]);
    const row=(await client.query<{plugin_origin:string;plugin_requester_user_id:string|null}>('SELECT plugin_origin,plugin_requester_user_id FROM background_tasks WHERE id=$1::BIGINT',[inserted.rows[0]!.id])).rows[0]!;
    assert.equal(row.plugin_origin,'requester'); assert.equal(row.plugin_requester_user_id,null);
    await client.query("INSERT INTO background_tasks(task_type) VALUES ('core.authority-proof')");
    await client.query('SAVEPOINT atomic_progress');
    await client.query("INSERT INTO plugin_task_schedule_cursors(owner_key,network_id,site_id,task_index,plugin_version,plugin_generation) VALUES ('test-owner',$1::BIGINT,$2::BIGINT,7,'1.0.0',1)",[network,site]);
    await client.query(base,['scheduled','test-owner','1.0.0','1','test-owner.verify',null]);
    await client.query('ROLLBACK TO SAVEPOINT atomic_progress'); await client.query('RELEASE SAVEPOINT atomic_progress');
    assert.equal((await client.query("SELECT * FROM plugin_task_schedule_cursors WHERE owner_key='test-owner'")).rows.length,0);
    await client.query("SELECT set_config('app.task_worker','false',true),set_config('app.is_platform_admin','false',true)");
    assert.equal((await client.query('SELECT * FROM plugin_task_schedule_cursors')).rows.length,0);
    await assert.rejects(client.query("INSERT INTO plugin_task_schedule_cursors(owner_key,network_id,site_id) VALUES ('test-owner',1,1)"),(error:unknown)=>(error as {code?:string}).code==='42501');
  } finally { await client.query('ROLLBACK');await client.end(); }
});
