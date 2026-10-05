import { createHash } from 'node:crypto';
import { formCreationCommandExpiry,formCreationCommandPolicy } from '@platform/api-client/form-creation-command';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { FormCreationCapacityError,FormCreationConflictError,FormNotFoundError } from './errors.ts';
import { databaseCount,definition,lockedFormById } from './form-records.ts';
import type { FormDefinition,FormsFieldSchemaStore } from './types.ts';

type CreationIntent={action:'create'|'duplicate';value:string;sourceFormId:string|null;templateKey?:string};
type CommandRow={command_action:'create'|'duplicate';request_fingerprint:string;destination_form_id:string};

export function formCreationFingerprint(action:CreationIntent['action'],value:string,templateKey?:string):string {
  return createHash('sha256').update(templateKey === undefined ? `${action}:${value}` : `${action}-template:${JSON.stringify([value,templateKey])}`,'utf8').digest('hex');
}

export async function runFormCreationCommand(client:PoolClient,tenant:TenantContext,requester:string,key:string,intent:CreationIntent,schemas:FormsFieldSchemaStore,authorize:(client:PoolClient)=>Promise<void>,effect:()=>Promise<FormDefinition>):Promise<FormDefinition> {
  await authorize(client);
  await commandLock(client,tenant,key);
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`form-create-owner:${tenant.network_id}:${tenant.site_id}:${requester}`]);
  const expires=await liveFormCreationDeadline(client,key);
  const scope=[tenant.network_id,tenant.site_id,requester];
  const fingerprint=formCreationFingerprint(intent.action,intent.value,intent.templateKey);
  const prior=await ownedCommand(client,tenant,requester,key);
  if(prior){
    if(prior.command_action!==intent.action||prior.request_fingerprint!==fingerprint)throw new FormCreationConflictError();
    return recoverDestination(client,tenant,key,prior.destination_form_id,schemas,authorize);
  }
  await client.query(`DELETE FROM form_creation_command WHERE (network_id,site_id,command_key) IN (
    SELECT network_id,site_id,command_key FROM form_creation_command
    WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND requester_user_id=$3::BIGINT AND expires_at<=clock_timestamp()
    ORDER BY expires_at,command_key LIMIT $4::INTEGER
  )`,[...scope,formCreationCommandPolicy.cleanupBatch]);
  const capacity=await client.query<{total:string}>(`SELECT COUNT(*)::TEXT AS total FROM form_creation_command
    WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND requester_user_id=$3::BIGINT`,scope);
  if(databaseCount(capacity.rows[0]?.total)>=formCreationCommandPolicy.maximumPendingPerUserSite)throw new FormCreationCapacityError();
  const result=await effect();
  await liveFormCreationDeadline(client,key);
  const accepted=await client.query(`INSERT INTO form_creation_command(network_id,site_id,requester_user_id,command_key,command_action,request_fingerprint,source_form_id,destination_form_id,expires_at)
    VALUES($1::BIGINT,$2::BIGINT,$3::BIGINT,$4::UUID,$5,$6,$7::BIGINT,$8::BIGINT,$9::TIMESTAMPTZ)
    ON CONFLICT(network_id,site_id,command_key) DO NOTHING RETURNING command_key`,[...scope,key,intent.action,fingerprint,intent.sourceFormId,result.id,new Date(expires)]);
  if(accepted.rowCount!==1)throw new FormCreationConflictError();
  await authorize(client);
  await liveFormCreationDeadline(client,key);
  return result;
}

export async function getFormCreationCommand(client:PoolClient,tenant:TenantContext,requester:string,key:string,schemas:FormsFieldSchemaStore,authorize:(client:PoolClient)=>Promise<void>):Promise<FormDefinition> {
  await authorize(client);await commandLock(client,tenant,key);await liveFormCreationDeadline(client,key);
  const row=await ownedCommand(client,tenant,requester,key);
  if(!row)throw new FormNotFoundError();
  return recoverDestination(client,tenant,key,row.destination_form_id,schemas,authorize);
}

async function recoverDestination(client:PoolClient,tenant:TenantContext,key:string,id:string,schemas:FormsFieldSchemaStore,authorize:(client:PoolClient)=>Promise<void>):Promise<FormDefinition> {
  await authorize(client);
  const row=await lockedFormById(client,tenant,id,'SHARE');if(!row)throw new FormNotFoundError();
  await schemas.lockForRead(client,row.field_group_id);
  const current=definition(row,await schemas.read(client,row.field_group_id));
  await authorize(client);await liveFormCreationDeadline(client,key);return current;
}

async function commandLock(client:PoolClient,tenant:TenantContext,key:string):Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`form-create-command:${tenant.network_id}:${tenant.site_id}:${key}`]);
}
async function ownedCommand(client:PoolClient,tenant:TenantContext,requester:string,key:string):Promise<CommandRow|undefined> {
  const rows=await client.query<CommandRow>(`SELECT command_action,request_fingerprint,destination_form_id::TEXT FROM form_creation_command
    WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND requester_user_id=$3::BIGINT AND command_key=$4::UUID`,[tenant.network_id,tenant.site_id,requester,key]);return rows.rows[0];
}
export async function liveFormCreationDeadline(client:PoolClient,key:string):Promise<number> {
  const clock=await client.query<{now_ms:string}>("SELECT (extract(epoch FROM clock_timestamp())*1000)::BIGINT::TEXT AS now_ms");
  const expires=formCreationCommandExpiry(key,Number(clock.rows[0]?.now_ms));
  if(expires===null)throw new FormCreationConflictError();return expires;
}
