/** Shared contribution metadata; the browser binds trusted renderers by key.
 * Placements and source content remain their relational Site/Post authorities. */
export const MAX_SITE_WIDGET_PLACEMENTS = 100;
import { PLUGIN_COMMAND_ID_PATTERN } from './plugin-command-identity.mjs';
export const SITE_WIDGET_PLACEMENT_ID_PATTERN = new RegExp(PLUGIN_COMMAND_ID_PATTERN, 'u');
export const CORE_WIDGET_DEFINITIONS = Object.freeze([
  Object.freeze({ key: 'core.important', sidebarId: 'member.right', label: 'Important links',
    description: 'A compact link to recent notifications.' }),
]);
