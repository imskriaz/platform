import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createFormCreationCommandKey,formCreationCommandExpiry } from '@platform/api-client/form-creation-command';
import { formCreationFingerprint } from '@platform/forms/server/creation-commands';

const connectionString=process.env.DATABASE_URL;
test('migration91 preserves legacy copies, owner isolation, immutable deadlines and pending maintenance',{
  skip:connectionString?false:'PostgreSQL is required for Forms creation migration acceptance.',timeout:30_000,
},async()=>{
  const fixture=await openPostgreSQLTestDatabase();let client=fixture.owner;
  try{
    await client.query('BEGIN');
    // An owned disposable database runs the original migrations verbatim;
    // no live command table is renamed, altered or rewritten by this fixture.
    const namespace=`form_commands_${randomUUID().replaceAll('-','')}`;
    await client.query(`CREATE SCHEMA ${namespace}`);await client.query(`GRANT USAGE ON SCHEMA ${namespace} TO app_runtime`);
    await client.query(`SET LOCAL search_path TO ${namespace},public`);
    await client.query("SELECT set_config('app.is_platform_admin','true',true),set_config('app.network_id','',true),set_config('app.site_id','',true),set_config('app.user_id','',true)");
    const network=(await client.query("INSERT INTO public.networks(name) VALUES('Creation migration acceptance') RETURNING id::TEXT")).rows[0].id;
    const site=(await client.query("INSERT INTO public.sites(network_id,name,url,is_primary,status) VALUES($1,'Creation migration acceptance',$2,true,'public') RETURNING id::TEXT",[network,`https://${namespace.replaceAll('_','-')}.example.test`])).rows[0].id;
    const owner=(await client.query("INSERT INTO public.users(email,display_name) VALUES($1,'Creation migration owner') RETURNING id::TEXT",[`${namespace}@example.test`])).rows[0].id;
    await client.query('CREATE TABLE background_tasks(task_type TEXT NOT NULL,status TEXT NOT NULL,lease_token UUID,lease_expires_at TIMESTAMPTZ)');
    await client.query("INSERT INTO background_tasks(task_type,status) VALUES('forms.duplication.cleanup','pending'),('forms.duplication.cleanup','running'),('forms.duplication.cleanup','completed'),('unrelated.cleanup','pending')");
    const lease=randomUUID();const deadline=new Date(Date.now()+60_000);
    await client.query("UPDATE background_tasks SET lease_token=$1,lease_expires_at=$2 WHERE status='running'",[lease,deadline]);
    const up=async(name:string)=>(await readFile(new URL(`../../../db/migrations/${name}`,import.meta.url),'utf8')).split('-- +migrate Down')[0]!;
    await client.query(await up('00090_form_duplication_commands.sql'));
    const key=createFormCreationCommandKey();const expiry=new Date(formCreationCommandExpiry(key)!);
    await client.query('INSERT INTO form_duplication_command(network_id,site_id,requester_user_id,command_key,source_form_id,destination_form_id,expires_at) VALUES($1,$2,$3,$4,11,12,$5)',[network,site,owner,key,expiry]);
    await client.query(await up('00091_form_creation_commands.sql'));
    const stored=(await client.query('SELECT *,source_form_id::TEXT AS source,destination_form_id::TEXT AS destination FROM form_creation_command')).rows[0];
    assert.equal(stored.command_key,key);assert.equal(stored.command_action,'duplicate');assert.equal(stored.request_fingerprint,formCreationFingerprint('duplicate','11'));assert.equal(stored.source,'11');assert.equal(stored.destination,'12');assert.equal(stored.expires_at.valueOf(),expiry.valueOf());assert.equal(String(stored.requester_user_id),owner);
    assert.equal((await client.query('SELECT to_regclass($1) AS old',[`${namespace}.form_duplication_command`])).rows[0].old,null);
    assert.deepEqual((await client.query('SELECT task_type,status FROM background_tasks ORDER BY status,task_type')).rows,[{task_type:'forms.duplication.cleanup',status:'completed'},{task_type:'forms.creations.cleanup',status:'pending'},{task_type:'unrelated.cleanup',status:'pending'},{task_type:'forms.creations.cleanup',status:'running'}]);
    const running=(await client.query("SELECT lease_token,lease_expires_at FROM background_tasks WHERE status='running'")).rows[0];assert.equal(running.lease_token,lease);assert.equal(running.lease_expires_at.valueOf(),deadline.valueOf());
    const protection=(await client.query("SELECT relrowsecurity,relforcerowsecurity,has_table_privilege('app_runtime',oid,'SELECT') AS can_read,has_table_privilege('app_runtime',oid,'INSERT') AS can_insert,has_table_privilege('app_runtime',oid,'DELETE') AS can_delete,has_table_privilege('app_runtime',oid,'UPDATE') AS can_update FROM pg_class WHERE oid='form_creation_command'::regclass")).rows[0];
    assert.deepEqual(protection,{relrowsecurity:true,relforcerowsecurity:true,can_read:true,can_insert:true,can_delete:true,can_update:false});
    const attempt=async(sql:string,code:string)=>{await client.query('SAVEPOINT invalid');await assert.rejects(client.query(sql),(error:unknown)=>(error as {code?:string}).code===code);await client.query('ROLLBACK TO SAVEPOINT invalid');await client.query('RELEASE SAVEPOINT invalid');};
    await attempt('UPDATE form_creation_command SET destination_form_id=13','23000');
    await client.query('COMMIT');
    client=fixture.runtime;await client.query('BEGIN');
    await client.query(`SET LOCAL search_path TO ${namespace},public`);
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query("SELECT set_config('app.is_platform_admin','true',true),set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),set_config('app.user_id',$3,true)",[network,site,owner]);
    assert.equal((await client.query('SELECT command_key FROM form_creation_command')).rowCount,1);
    await attempt('UPDATE form_creation_command SET destination_form_id=13','42501');
    assert.equal((await client.query('DELETE FROM form_creation_command')).rowCount,0);
    await client.query("SELECT set_config('app.user_id','',true)");assert.equal((await client.query('SELECT command_key FROM form_creation_command')).rowCount,0);
    await client.query("SELECT set_config('app.user_id',$1,true),set_config('app.site_id','',true)",[owner]);assert.equal((await client.query('SELECT command_key FROM form_creation_command')).rowCount,0);
  }finally{await client.query('ROLLBACK').catch(()=>undefined);await fixture.close();}
});
