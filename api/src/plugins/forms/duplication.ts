import { randomUUID } from 'node:crypto';
import { formDuplicationCommandExpiry, formDuplicationCommandPolicy } from '@platform/api-client/form-duplication-command';
import type { FieldGroupDefinition } from '@platform/field';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { FormDuplicationCapacityError, FormDuplicationConflictError, FormNotFoundError, InvalidStoredFormError } from './errors.ts';
import { databaseCount, definition, formById, lockedFormById, replaceFormMeta } from './form-records.ts';
import { assertStoredFormSchema, updateFormInput } from './validation.ts';
import type { FormDefinition, FormsFieldSchemaStore } from './types.ts';

export async function duplicateSavedForm(client:PoolClient, tenant:TenantContext, requester:string, creator:string|null, source:string, key:string, schemas:FormsFieldSchemaStore, authorize:(client:PoolClient)=>Promise<void>):Promise<FormDefinition> {
  await authorize(client);
  // All owners share the key lock. Per-owner admission follows it consistently;
  // scoped cleanup and capacity cannot race across commands from the same user.
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`form-duplicate:${tenant.network_id}:${tenant.site_id}:${key}`]);
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`form-duplicate-owner:${tenant.network_id}:${tenant.site_id}:${requester}`]);
  const expires = await liveDeadline(client,key);
  const scope = [tenant.network_id,tenant.site_id,requester];
  const prior = await client.query<{source_form_id:string;destination_form_id:string}>(`
    SELECT source_form_id::TEXT,destination_form_id::TEXT FROM form_duplication_command
    WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND requester_user_id=$3::BIGINT AND command_key=$4::UUID
  `,[...scope,key]);
  const receipt = prior.rows[0];
  if (receipt) {
    if (receipt.source_form_id !== source) throw new FormDuplicationConflictError();
    await authorize(client);
    const destination = await lockedFormById(client,tenant,receipt.destination_form_id,'SHARE');
    if (!destination) throw new FormNotFoundError();
    await schemas.lockForRead(client,destination.field_group_id);
    const current=definition(destination,await schemas.read(client,destination.field_group_id));
    await authorize(client);
    await liveDeadline(client,key);
    return current;
  }
  await client.query(`
    DELETE FROM form_duplication_command WHERE (network_id,site_id,command_key) IN (
      SELECT network_id,site_id,command_key FROM form_duplication_command
      WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND requester_user_id=$3::BIGINT AND expires_at<=clock_timestamp()
      ORDER BY expires_at,command_key LIMIT $4::INTEGER
    )
  `,[...scope,formDuplicationCommandPolicy.cleanupBatch]);
  const capacity = await client.query<{total:string}>(`
    SELECT COUNT(*)::TEXT AS total FROM form_duplication_command
    WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND requester_user_id=$3::BIGINT
  `,scope);
  if (databaseCount(capacity.rows[0]?.total)>=formDuplicationCommandPolicy.maximumPendingPerUserSite) throw new FormDuplicationCapacityError();
  const row = await lockedFormById(client,tenant,source,'SHARE');
  if (!row) throw new FormNotFoundError();
  await schemas.lockForRead(client,row.field_group_id);
  const original = definition(row,await schemas.read(client,row.field_group_id));
  let copied;
  try { copied = updateFormInput({
    name:duplicatedFormName(original.name),status:'draft',revision:original.revision,
    save_and_continue:original.save_and_continue===true,description:original.description,
    submit_label:original.submit_label,confirmation_message:original.confirmation_message,
    confirmation:original.confirmation,confirmations:original.confirmations,notifications:original.notifications,
    schema:{...original.schema,groups:independentGroups(original.schema.groups)},
  }); }
  catch { throw new InvalidStoredFormError(); }
  const stored = await schemas.create(client,{networkId:tenant.network_id,siteId:tenant.site_id},`form-${randomUUID()}`,copied.schema.groups);
  assertStoredFormSchema(stored.schema);
  const created = await client.query<{id:string}>(`
    INSERT INTO form(network_id,site_id,field_group_id,created_by_user_id,name,status)
    VALUES($1::BIGINT,$2::BIGINT,$3::BIGINT,$4::BIGINT,$5,'draft') RETURNING id::TEXT
  `,[tenant.network_id,tenant.site_id,stored.rootGroupId,creator,copied.name]);
  const destination = created.rows[0]?.id;
  if (!destination) throw new Error('PostgreSQL did not return the duplicated Form.');
  await replaceFormMeta(client,tenant,destination,copied);
  await liveDeadline(client,key);
  const saved = await client.query(`
    INSERT INTO form_duplication_command(network_id,site_id,requester_user_id,command_key,source_form_id,destination_form_id,expires_at)
    VALUES($1::BIGINT,$2::BIGINT,$3::BIGINT,$4::UUID,$5::BIGINT,$6::BIGINT,$7::TIMESTAMPTZ)
    ON CONFLICT(network_id,site_id,command_key) DO NOTHING RETURNING command_key
  `,[...scope,key,source,destination,new Date(expires)]);
  if (saved.rowCount !== 1) throw new FormDuplicationConflictError();
  // Authorization can be revoked while a slow dependency was cloning fields.
  await authorize(client);
  const cloned = await formById(client,tenant,destination);
  if (!cloned) throw new FormNotFoundError();
  await liveDeadline(client,key);
  return definition(cloned,stored.schema);
}

async function liveDeadline(client:PoolClient,key:string):Promise<number> {
  const clock=await client.query<{now_ms:string}>("SELECT (extract(epoch FROM clock_timestamp())*1000)::BIGINT::TEXT AS now_ms");
  const expires=formDuplicationCommandExpiry(key,Number(clock.rows[0]?.now_ms));
  if(expires===null)throw new FormDuplicationConflictError();
  return expires;
}

export function independentGroups(groups:readonly FieldGroupDefinition[]):FieldGroupDefinition[] {
  return groups.map(group=>{
    const {id:_id,...copy} = structuredClone(group);
    return {...copy,groups:independentGroups(copy.groups),fields:copy.fields.map(field=>{const {id:_fieldId,...candidate}=field;return candidate;})};
  });
}

export function duplicatedFormName(name:string):string {
  let prefix='';
  for(const character of name){if(prefix.length+character.length>193)break;prefix+=character;}
  return `${prefix} (copy)`;
}
