import type {PoolClient} from 'pg';
import type {PluginManifest} from './types.ts';
import type {AdminRequestContext} from '../admin-control/types.ts';
import type {LanguageRegistry} from '../languages/registry.ts';
import {lockPrimaryLocaleAvailability,lockPrimaryLocaleSite,primaryLocaleIsActive} from '../languages/primary-locale.ts';
import {PluginApplicationUnavailableError} from './application-settings.ts';

/** Notification sources are signed owner-catalog messages, never Plugin-input
 * prose. Selected requester locale falls back to the active Site primary. */
export function pluginHostMessageResolver(registry:()=>Pick<LanguageRegistry,'catalog'|'manifests'>){
  return async(client:PoolClient,manifest:PluginManifest,context:AdminRequestContext,message:string)=>{
    if(!manifest.runtime?.messages.includes(message)||!manifest.translation)throw new PluginApplicationUnavailableError();
    const rows=(await client.query<{primary_locale:string;selected_locale:string}>(
      `SELECT site.default_locale AS primary_locale,account.locale AS selected_locale FROM sites site JOIN users account ON account.id=$3::BIGINT
       WHERE site.network_id=$1::BIGINT AND site.id=$2::BIGINT`,[context.tenant.network_id,context.tenant.site_id,context.actor.userId])).rows;
    const row=rows[0];if(!row)throw new PluginApplicationUnavailableError();
    const languages=registry();
    if(!await primaryLocaleIsActive(client,context.tenant,row.primary_locale,languages.manifests()))throw new PluginApplicationUnavailableError();
    const selected=await primaryLocaleIsActive(client,context.tenant,row.selected_locale,languages.manifests())?row.selected_locale:row.primary_locale;
    const selectedCatalog=await languages.catalog(selected,manifest.translation.textDomain);
    if(selectedCatalog&&(selectedCatalog.locale!==selected||selectedCatalog.text_domain!==manifest.translation.textDomain))throw new PluginApplicationUnavailableError();
    const translated=selectedCatalog?.messages[message]?.[0];
    let output=translated;
    if(!output&&selected!==row.primary_locale){const primaryCatalog=await languages.catalog(row.primary_locale,manifest.translation.textDomain);
      if(primaryCatalog&&(primaryCatalog.locale!==row.primary_locale||primaryCatalog.text_domain!==manifest.translation.textDomain))throw new PluginApplicationUnavailableError();
      output=primaryCatalog?.messages[message]?.[0];}
    output ||= message;
    if(Buffer.byteLength(output)>8192||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(output))throw new PluginApplicationUnavailableError();
    return output;
  };
}
export async function lockPluginHostMessageLanguages(client:PoolClient,context:AdminRequestContext){
  await lockPrimaryLocaleAvailability(client,context.tenant.network_id);await lockPrimaryLocaleSite(client,context.tenant);
}
