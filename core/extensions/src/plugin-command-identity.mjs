/** Canonical Plugin command UUID format. The OpenAPI invocation schema uses
 * this same constraint; identity does not confer authorization or tenancy.
 */
export const PLUGIN_COMMAND_ID_PATTERN = '^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$';
const PATTERN = new RegExp(PLUGIN_COMMAND_ID_PATTERN, 'u');
export function validPluginCommandIdentity(value) { return typeof value === 'string' && value.length === 36 && PATTERN.test(value); }
