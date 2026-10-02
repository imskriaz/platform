import type { ComponentType } from 'react';
import type { PluginUiModule, PluginUiRegistration, PluginUiScreenProps } from '@platform/plugin-ui-sdk/v1';
import { PLUGIN_UI_SDK_VERSION } from '@platform/extensions';

export type PluginUiRegistry = Readonly<{
  signal: AbortSignal;
  screen(key: string): ComponentType<PluginUiScreenProps> | undefined;
  revoke(): void;
}>;

export function registerPluginUi(module: unknown, owner: string, allowedScreens: readonly string[]): PluginUiRegistry {
  if (!module || typeof module !== 'object' || (module as PluginUiModule).sdkVersion !== PLUGIN_UI_SDK_VERSION || typeof (module as PluginUiModule).register !== 'function') throw new Error('The Plugin UI SDK is unsupported.');
  let active = true;
  const controller = new AbortController();
  let registering = true;
  const entries = new Map<string, ComponentType<PluginUiScreenProps>>();
  const scope: PluginUiRegistration = Object.freeze({
    signal: controller.signal,
    registerScreen(key, screen) {
      if (!active || !registering) throw new Error('The Plugin UI registration is closed.');
      if (!key.startsWith(`${owner}.`) || !allowedScreens.includes(key) || entries.has(key) || typeof screen !== 'function') throw new Error('The Plugin UI screen registration is invalid.');
      entries.set(key, screen);
    },
  });
  try {
    const returned: unknown = (module as PluginUiModule).register(scope);
    if (returned && typeof returned === 'object' && 'then' in returned && typeof returned.then === 'function') void Promise.resolve(returned).catch(() => undefined);
    if (returned !== undefined || allowedScreens.some((key) => !entries.has(key))) throw new Error('The Plugin UI registration is incomplete.');
  } catch (error) { active = false; controller.abort(); entries.clear(); throw error; }
  finally { registering = false; }
  return Object.freeze({ signal: controller.signal, screen: (key: string) => active ? entries.get(key) : undefined, revoke() { active = false; controller.abort(); entries.clear(); } });
}
