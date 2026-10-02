export const PLUGIN_UI_SDK_VERSION = 1;
export const PLUGIN_UI_SDK_IMPORT = '@platform/plugin-ui-sdk/v1';
export const PLUGIN_UI_ENTRY = 'ui.mjs';
export const PLUGIN_UI_MAX_BYTES = 1024 * 1024;
export const PLUGIN_UI_MAX_SCREENS = 16;
export const PLUGIN_UI_MAX_GENERATIONS = 16;
export const PLUGIN_UI_TIMEOUT_MS = 10_000;
export const PLUGIN_UI_MAX_ATTEMPTS = 2;
export const PLUGIN_UI_MAX_MESSAGES = 128;

export type PluginUi = Readonly<{ sdkVersion: 1; entry: 'ui.mjs'; screens: readonly string[]; messages: readonly string[] }>;

/** A signed capability declaration for reviewed same-origin executable UI. */
export function parsePluginUi(value: unknown, owner: string, screenKeys: readonly string[]): PluginUi {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some((key) => !['sdkVersion', 'entry', 'screens', 'messages'].includes(key))
    || input.sdkVersion !== PLUGIN_UI_SDK_VERSION || input.entry !== PLUGIN_UI_ENTRY
    || !Array.isArray(input.screens) || input.screens.length < 1 || input.screens.length > PLUGIN_UI_MAX_SCREENS) invalid();
  const screens = input.screens.map((key: unknown) => {
    if (typeof key !== 'string' || !key.startsWith(`${owner}.`) || !/^[a-z][a-z0-9_]{0,47}$/u.test(key.slice(owner.length + 1)) || !screenKeys.includes(key)) invalid();
    return key;
  });
  if (new Set(screens).size !== screens.length) invalid();
  if (!Array.isArray(input.messages) || input.messages.length > PLUGIN_UI_MAX_MESSAGES) invalid();
  const messages = input.messages.map((message: unknown) => {
    if (typeof message !== 'string' || !message.trim() || message.length > 160 || /[\u0000-\u001f\u007f]/u.test(message)) invalid();
    return message;
  });
  if (new Set(messages).size !== messages.length) invalid();
  return Object.freeze({ sdkVersion: PLUGIN_UI_SDK_VERSION, entry: PLUGIN_UI_ENTRY, screens: Object.freeze(screens), messages: Object.freeze(messages) });
}

function invalid(): never { throw new TypeError('The Plugin UI declaration is invalid.'); }
