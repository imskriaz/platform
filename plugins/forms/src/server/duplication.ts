import { randomUUID } from 'node:crypto';
import { runFormCreationCommand } from './creation-commands.ts';
import type { FieldGroupDefinition } from '@platform/field';
import type { PoolClient } from 'pg';
import type { TenantContext } from '@platform/api/tenancy';
import { FormNotFoundError, InvalidStoredFormError } from './errors.ts';
import { definition, formById, lockedFormById, replaceFormMeta } from './form-records.ts';
import { assertStoredFormSchema, updateFormInput } from './validation.ts';
import type { FormDefinition, FormsFieldSchemaStore } from './types.ts';

export async function duplicateSavedForm(client:PoolClient, tenant:TenantContext, requester:string, creator:string|null, source:string, key:string, schemas:FormsFieldSchemaStore, authorize:(client:PoolClient)=>Promise<void>):Promise<FormDefinition> {
  return runFormCreationCommand(client,tenant,requester,key,{action:'duplicate',value:source,sourceFormId:source},schemas,authorize,async()=>{
  const row = await lockedFormById(client,tenant,source,'SHARE');
  if (!row) throw new FormNotFoundError();
  await schemas.lockForRead(client,row.field_group_id);
  const original = definition(row,await schemas.read(client,row.field_group_id));
  let copied;
  try { copied = updateFormInput({
    name:duplicatedFormName(original.name),status:'draft',revision:original.revision,
    opens_at: original.opens_at, closes_at: original.closes_at, response_limit: original.response_limit,
    save_and_continue:original.save_and_continue===true,description:original.description,
    retention_days:original.retention_days ?? null,
    spam_protection: original.spam_protection ?? { honeypot: false },
    submit_label:original.submit_label,confirmation_message:original.confirmation_message,
    confirmation:original.confirmation,confirmations:original.confirmations,notifications:original.notifications,webhooks:original.webhooks,
    schema:{...original.schema,groups:independentGroups(original.schema.groups)},
  }); }
  catch { throw new InvalidStoredFormError(); }
  const stored = await schemas.create(client,{networkId:tenant.network_id,siteId:tenant.site_id},`form-${randomUUID()}`,copied.schema.groups);
  assertStoredFormSchema(stored.schema);
  const created = await client.query<{id:string}>(`
    INSERT INTO form(network_id,site_id,field_group_id,created_by_user_id,name,status,opens_at,closes_at,response_limit)
    VALUES($1::BIGINT,$2::BIGINT,$3::BIGINT,$4::BIGINT,$5,'draft',$6::TIMESTAMPTZ,$7::TIMESTAMPTZ,$8::INTEGER) RETURNING id::TEXT
  `,[tenant.network_id,tenant.site_id,stored.rootGroupId,creator,copied.name,copied.opens_at,copied.closes_at,copied.response_limit]);
  const destination = created.rows[0]?.id;
  if (!destination) throw new Error('PostgreSQL did not return the duplicated Form.');
  await replaceFormMeta(client,tenant,destination,copied);
  const cloned = await formById(client,tenant,destination);
  if (!cloned) throw new FormNotFoundError();
  return definition(cloned,stored.schema);
  });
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
