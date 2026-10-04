import type { ComponentType, ReactNode } from 'react';

/** Public contract version for Admin Theme Plugins. */
export const ADMIN_THEME_API_VERSION = 1;

const MAX_CONTRIBUTIONS = 256;
const MAX_COLUMNS = 128;
const MAX_TOKENS = 128;
const KEY_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/u;
const NAMESPACED_KEY_PATTERN = /^[a-z][a-z0-9_-]{0,63}\.[a-z][a-z0-9_-]{0,63}$/u;
const CAPABILITY_PATTERN = /^[a-z][a-z0-9_.:-]{0,127}$/u;
const SLUG_PATTERN = /^[a-z][a-z0-9_-]{0,127}$/u;
const ROUTE_PATTERN = /^\/[a-zA-Z0-9][a-zA-Z0-9/_-]{0,255}$/u;
const ASSET_PATTERN = /^(?:\/[a-zA-Z0-9][a-zA-Z0-9/_.-]{0,511}|https:\/\/[^\s]{1,480})$/u;

export type AdminThemeArea = 'site' | 'network' | 'platform';
export type AdminScreenKind = 'dashboard' | 'list' | 'editor' | 'settings';
export type AdminAssetKind = 'style' | 'script';
export type AdminAssetStrategy = 'head' | 'defer' | 'module';
export type AdminFieldType = 'text' | 'textarea' | 'number' | 'boolean' | 'select' | 'url' | 'email';

export type AdminThemeTokenName =
  | 'surface.canvas'
  | 'surface.panel'
  | 'surface.navigation'
  | 'surface.topbar'
  | 'surface.muted'
  | 'text.primary'
  | 'text.muted'
  | 'text.inverse'
  | 'border.default'
  | 'accent.primary'
  | 'accent.strong'
  | 'focus.ring'
  | 'layout.navigation'
  | 'layout.navigation-collapsed'
  | 'layout.toolbar'
  | 'layout.toolbar-mobile'
  | 'layout.content-padding'
  | 'density.control'
  | 'density.row';

export type AdminThemeTokens = Readonly<Record<AdminThemeTokenName, string>>;
export type AdminThemeTokenOverrides = Readonly<Partial<Record<AdminThemeTokenName, string>>>;

/** The standard semantic values used when a Theme does not override a token. */
export const ADMIN_THEME_DEFAULT_TOKENS: AdminThemeTokens = Object.freeze({
  'surface.canvas': 'color-mix(in srgb, var(--site-background) 72%, var(--site-surface) 28%)',
  'surface.panel': 'var(--site-surface)',
  'surface.navigation': 'color-mix(in srgb, var(--appearance-text) 88%, var(--appearance-background) 12%)',
  'surface.topbar': 'color-mix(in srgb, var(--appearance-text) 92%, var(--appearance-background) 8%)',
  'surface.muted': 'color-mix(in srgb, var(--site-background) 82%, var(--site-surface) 18%)',
  'text.primary': 'var(--site-text)',
  'text.muted': 'var(--site-muted-text)',
  'text.inverse': 'var(--site-on-primary)',
  'border.default': 'var(--site-border)',
  'accent.primary': 'var(--site-link)',
  'accent.strong': 'var(--site-primary)',
  'focus.ring': 'var(--site-focus)',
  'layout.navigation': 'var(--site-navigation-width)',
  'layout.navigation-collapsed': '2.25rem',
  'layout.toolbar': '2rem',
  'layout.toolbar-mobile': '2.75rem',
  'layout.content-padding': 'var(--site-page-gutter)',
  'density.control': 'var(--site-control-height)',
  'density.row': '2.75rem',
});

export type AdminThemeShellContext = Readonly<{
  area: AdminThemeArea;
  screenKey?: string;
  path: string;
  siteName?: string;
  networkName?: string;
  userDisplayName?: string;
}>;

export type AdminThemeMenuItem = Readonly<{
  key: string;
  label: string;
  href: string;
  active: boolean;
  children?: readonly AdminThemeMenuItem[];
}>;

export type AdminThemeRootProps = Readonly<{
  context: AdminThemeShellContext;
  children: ReactNode;
}>;

export type AdminThemeTopbarProps = Readonly<{
  context: AdminThemeShellContext;
  children?: ReactNode;
}>;

export type AdminThemeNavigationProps = Readonly<{
  context: AdminThemeShellContext;
  menus: readonly AdminThemeMenuItem[];
  children?: ReactNode;
}>;

export type AdminThemeContentProps = Readonly<{
  context: AdminThemeShellContext;
  children: ReactNode;
}>;

export type AdminThemeFooterProps = Readonly<{
  context: AdminThemeShellContext;
  children?: ReactNode;
}>;

export type AdminThemeShell = Readonly<{
  Root: ComponentType<AdminThemeRootProps>;
  Topbar: ComponentType<AdminThemeTopbarProps>;
  Navigation: ComponentType<AdminThemeNavigationProps>;
  Content: ComponentType<AdminThemeContentProps>;
  Footer: ComponentType<AdminThemeFooterProps>;
}>;

export type AdminScreenContext = AdminThemeShellContext & Readonly<{
  screenKey: string;
  capability: string;
  recordId?: string;
}>;

export type AdminScreenDefinition = Readonly<{
  key: string;
  area: AdminThemeArea;
  kind: AdminScreenKind;
  route: string;
  title: string;
  capability: string;
  render: ComponentType<Readonly<{ context: AdminScreenContext }>>;
}>;

export type AdminMenuDefinition = Readonly<{
  key: string;
  area: AdminThemeArea;
  page_title: string;
  menu_title: string;
  capability: string;
  menu_slug: string;
  href: string;
  screen_key?: string;
  parent_slug?: string;
  icon_url?: string;
  position?: number | null;
}>;

export type AdminTableColumnContext = Readonly<{
  screenKey: string;
  tableKey: string;
  area: AdminThemeArea;
}>;

export type AdminTableColumn = Readonly<{
  key: string;
  label: string;
  sortable?: boolean;
  align?: 'start' | 'center' | 'end';
  priority?: number;
  render: ComponentType<Readonly<{
    value: unknown;
    row: Readonly<Record<string, unknown>>;
    context: AdminTableColumnContext;
  }>>;
}>;

export type AdminTableDefinition = Readonly<{
  key: string;
  screen_key: string;
  label: string;
  columns: readonly AdminTableColumn[];
  primary_column?: string;
}>;

export type AdminEditorPanelDefinition = Readonly<{
  key: string;
  screen_key: string;
  title: string;
  priority?: number;
  render: ComponentType<Readonly<{
    context: AdminScreenContext;
    children?: ReactNode;
  }>>;
}>;

export type AdminSettingsSectionDefinition = Readonly<{
  key: string;
  screen_key: string;
  title: string;
  description?: string;
  priority?: number;
}>;

export type AdminSettingsFieldDefinition = Readonly<{
  key: string;
  section_key: string;
  setting_key: string;
  label: string;
  description?: string;
  type: AdminFieldType;
  required?: boolean;
  default_value?: string | number | boolean;
  options?: readonly Readonly<{ value: string; label: string }>[];
  validate?: (value: unknown) => string | undefined;
}>;

export type AdminAssetDefinition = Readonly<{
  key: string;
  kind: AdminAssetKind;
  src: string;
  strategy?: AdminAssetStrategy;
  screen_key?: string;
}>;

export type AdminThemeDefinition = Readonly<{
  key: string;
  apiVersion: number;
  tokens: AdminThemeTokens;
  shell: AdminThemeShell;
  menus: readonly AdminMenuDefinition[];
  screens: readonly AdminScreenDefinition[];
  tables: readonly AdminTableDefinition[];
  editorPanels: readonly AdminEditorPanelDefinition[];
  settingsSections: readonly AdminSettingsSectionDefinition[];
  settingsFields: readonly AdminSettingsFieldDefinition[];
  assets: readonly AdminAssetDefinition[];
}>;

export type AdminThemeManifest = Readonly<{
  key: string;
  apiVersion: number;
}>;

export type RegisteredAdminTheme = Readonly<{
  manifest: AdminThemeManifest;
  theme: AdminThemeDefinition;
}>;

export type AdminThemeRegistrar = Readonly<{
  register_menu(menu: AdminMenuDefinition): string;
  register_screen(screen: AdminScreenDefinition): string;
  register_table(table: AdminTableDefinition): string;
  register_editor_panel(panel: AdminEditorPanelDefinition): string;
  register_settings_section(section: AdminSettingsSectionDefinition): string;
  register_settings_field(field: AdminSettingsFieldDefinition): string;
  register_asset(asset: AdminAssetDefinition): string;
}>;

export type AdminThemeRegistry = Readonly<{
  /** Canonical safe fallback used when a persisted selection is absent or no longer registered. */
  defaultKey: string;
  resolve(key: string | null | undefined): Readonly<{
    theme: AdminThemeDefinition;
    fallbackReason: 'missing' | 'unknown' | null;
  }>;
  keys(): readonly string[];
  menus(themeKey: string | null | undefined, area: AdminThemeArea): readonly AdminMenuDefinition[];
  screens(themeKey: string | null | undefined, area?: AdminThemeArea): readonly AdminScreenDefinition[];
  screen(themeKey: string | null | undefined, key: string): AdminScreenDefinition | undefined;
  table(themeKey: string | null | undefined, key: string): AdminTableDefinition | undefined;
  editorPanels(themeKey: string | null | undefined, screenKey: string): readonly AdminEditorPanelDefinition[];
  settingsSections(themeKey: string | null | undefined, screenKey: string): readonly AdminSettingsSectionDefinition[];
  settingsFields(themeKey: string | null | undefined, sectionKey: string): readonly AdminSettingsFieldDefinition[];
  assets(themeKey: string | null | undefined, screenKey?: string): readonly AdminAssetDefinition[];
}>;

export function createAdminTheme(
  key: string,
  configuration: Readonly<{ tokens?: AdminThemeTokenOverrides; shell: AdminThemeShell }>,
  register: (registrar: AdminThemeRegistrar) => void,
): AdminThemeDefinition {
  assertKey(key, 'Admin Theme');
  if (!configuration || typeof configuration !== 'object') throw new TypeError(`Admin Theme ${key} configuration is invalid.`);
  if (typeof register !== 'function') throw new TypeError(`Admin Theme ${key} must provide a registrar.`);
  assertShell(key, configuration.shell);
  const contributions = {
    menus: [] as AdminMenuDefinition[],
    screens: [] as AdminScreenDefinition[],
    tables: [] as AdminTableDefinition[],
    editorPanels: [] as AdminEditorPanelDefinition[],
    settingsSections: [] as AdminSettingsSectionDefinition[],
    settingsFields: [] as AdminSettingsFieldDefinition[],
    assets: [] as AdminAssetDefinition[],
  };
  const keys = new Set<string>();
  const add = <T extends { key: string }>(value: T, label: string, target: T[]): string => {
    assertOwnedKey(key, value.key, label);
    if (keys.has(value.key)) throw new Error(`Admin Theme ${key} contribution ${JSON.stringify(value.key)} is registered more than once.`);
    if (keys.size >= MAX_CONTRIBUTIONS) throw new Error(`Admin Theme ${key} exceeds its contribution bound.`);
    keys.add(value.key);
    target.push(Object.freeze({ ...value }));
    return value.key;
  };
  const registrar: AdminThemeRegistrar = Object.freeze({
    register_menu: (menu) => add(validateMenu(menu), 'Menu', contributions.menus),
    register_screen: (screen) => add(validateScreen(screen), 'Screen', contributions.screens),
    register_table: (table) => add(validateTable(table), 'Table', contributions.tables),
    register_editor_panel: (panel) => add(validateEditorPanel(panel), 'Editor panel', contributions.editorPanels),
    register_settings_section: (section) => add(validateSettingsSection(section), 'Settings section', contributions.settingsSections),
    register_settings_field: (field) => add(validateSettingsField(field), 'Settings field', contributions.settingsFields),
    register_asset: (asset) => add(validateAsset(asset), 'Asset', contributions.assets),
  });
  register(registrar);
  const theme: AdminThemeDefinition = Object.freeze({
    key,
    apiVersion: ADMIN_THEME_API_VERSION,
    tokens: freezeTokens(configuration.tokens),
    shell: Object.freeze({ ...configuration.shell }),
    menus: Object.freeze([...contributions.menus]),
    screens: Object.freeze([...contributions.screens]),
    tables: Object.freeze([...contributions.tables]),
    editorPanels: Object.freeze([...contributions.editorPanels]),
    settingsSections: Object.freeze([...contributions.settingsSections]),
    settingsFields: Object.freeze([...contributions.settingsFields]),
    assets: Object.freeze([...contributions.assets]),
  });
  validateReferences(theme);
  return theme;
}

export function createAdminThemeRegistry(
  registrations: readonly (AdminThemeDefinition | RegisteredAdminTheme)[],
  defaultKey: string,
): AdminThemeRegistry {
  assertKey(defaultKey, 'Default Admin Theme');
  const themes = new Map<string, AdminThemeDefinition>();
  for (const registration of registrations) {
    const theme = 'theme' in registration ? validateRegistered(registration).theme : registration;
    validateTheme(theme);
    if (themes.has(theme.key)) throw new Error(`Admin Theme ${theme.key} is registered more than once.`);
    themes.set(theme.key, theme);
  }
  const defaultTheme = themes.get(defaultKey);
  if (!defaultTheme) throw new Error(`The Admin Theme registry does not contain default theme ${defaultKey}.`);
  const resolveTheme = (key: string | null | undefined) => themes.get(key ?? '') ?? defaultTheme;
  return Object.freeze({
    defaultKey,
    resolve(key) {
      const theme = themes.get(key ?? '');
      return Object.freeze({ theme: theme ?? defaultTheme, fallbackReason: theme ? null : key ? 'unknown' : 'missing' });
    },
    keys: () => Object.freeze([...themes.keys()]),
    menus: (key, area) => Object.freeze(resolveTheme(key).menus.filter((menu) => menu.area === area)),
    screens: (key, area) => Object.freeze(resolveTheme(key).screens.filter((screen) => area === undefined || screen.area === area)),
    screen: (key, screenKey) => resolveTheme(key).screens.find((screen) => screen.key === screenKey),
    table: (key, tableKey) => resolveTheme(key).tables.find((table) => table.key === tableKey),
    editorPanels: (key, screenKey) => Object.freeze(resolveTheme(key).editorPanels.filter((panel) => panel.screen_key === screenKey)),
    settingsSections: (key, screenKey) => Object.freeze(resolveTheme(key).settingsSections.filter((section) => section.screen_key === screenKey)),
    settingsFields: (key, sectionKey) => Object.freeze(resolveTheme(key).settingsFields.filter((field) => field.section_key === sectionKey)),
    assets: (key, screenKey) => Object.freeze(resolveTheme(key).assets.filter((asset) => asset.screen_key === undefined || asset.screen_key === screenKey)),
  });
}

function validateRegistered(registration: RegisteredAdminTheme): RegisteredAdminTheme {
  if (!registration || typeof registration !== 'object' || !registration.manifest || !registration.theme)
    throw new TypeError('A compiled Admin Theme registration is invalid.');
  assertKey(registration.manifest.key, 'Admin Theme manifest');
  if (registration.manifest.key !== registration.theme.key) throw new Error(`Admin Theme implementation ${registration.theme.key} does not match manifest ${registration.manifest.key}.`);
  if (registration.manifest.apiVersion !== ADMIN_THEME_API_VERSION) throw new Error(`Admin Theme ${registration.manifest.key} requires an unsupported API version.`);
  return registration;
}

function validateTheme(theme: AdminThemeDefinition): void {
  assertKey(theme.key, 'Admin Theme');
  if (theme.apiVersion !== ADMIN_THEME_API_VERSION) throw new Error(`Admin Theme ${theme.key} requires an unsupported API version.`);
  assertShell(theme.key, theme.shell);
  freezeTokens(theme.tokens);
  for (const contribution of [...theme.menus, ...theme.screens, ...theme.tables, ...theme.editorPanels, ...theme.settingsSections, ...theme.settingsFields, ...theme.assets]) {
    assertOwnedKey(theme.key, contribution.key, 'Contribution');
  }
  validateReferences(theme);
}

function validateReferences(theme: AdminThemeDefinition): void {
  const screenKeys = new Set(theme.screens.map(({ key }) => key));
  const sectionKeys = new Set(theme.settingsSections.map(({ key }) => key));
  const tableKeys = new Set<string>();
  for (const menu of theme.menus) if (menu.screen_key && !screenKeys.has(menu.screen_key)) throw new Error(`Admin menu ${menu.key} references unregistered screen ${menu.screen_key}.`);
  for (const table of theme.tables) {
    if (!screenKeys.has(table.screen_key)) throw new Error(`Admin table ${table.key} references unregistered screen ${table.screen_key}.`);
    if (tableKeys.has(table.key)) throw new Error(`Admin table ${table.key} is registered more than once.`);
    tableKeys.add(table.key);
    if (table.primary_column && !table.columns.some(({ key }) => key === table.primary_column)) throw new Error(`Admin table ${table.key} references an unregistered primary column.`);
  }
  for (const panel of theme.editorPanels) if (!screenKeys.has(panel.screen_key)) throw new Error(`Editor panel ${panel.key} references unregistered screen ${panel.screen_key}.`);
  for (const section of theme.settingsSections) if (!screenKeys.has(section.screen_key)) throw new Error(`Settings section ${section.key} references unregistered screen ${section.screen_key}.`);
  for (const field of theme.settingsFields) if (!sectionKeys.has(field.section_key)) throw new Error(`Settings field ${field.key} references unregistered section ${field.section_key}.`);
  for (const asset of theme.assets) if (asset.screen_key && !screenKeys.has(asset.screen_key)) throw new Error(`Admin asset ${asset.key} references unregistered screen ${asset.screen_key}.`);
}

function freezeTokens(overrides: AdminThemeTokenOverrides | AdminThemeTokens | undefined): AdminThemeTokens {
  if (overrides !== undefined && (!overrides || typeof overrides !== 'object' || Array.isArray(overrides))) throw new TypeError('Admin Theme tokens must be an object.');
  const entries = Object.entries(overrides ?? {});
  if (entries.length > MAX_TOKENS) throw new TypeError(`Admin Theme tokens exceed ${MAX_TOKENS} entries.`);
  const tokens: Record<string, string> = { ...ADMIN_THEME_DEFAULT_TOKENS };
  for (const [name, value] of entries) {
    if (!(name in ADMIN_THEME_DEFAULT_TOKENS)) throw new TypeError(`Admin Theme token ${name} is not a semantic token.`);
    if (typeof value !== 'string' || value.length === 0 || value.length > 512 || /[<>;{}\u0000-\u001f]/u.test(value)) throw new TypeError(`Admin Theme token ${name} has an invalid value.`);
    tokens[name] = value;
  }
  return Object.freeze(tokens) as AdminThemeTokens;
}

function assertShell(themeKey: string, shell: AdminThemeShell): void {
  if (!shell || typeof shell !== 'object') throw new TypeError(`Admin Theme ${themeKey} shell is invalid.`);
  for (const name of ['Root', 'Topbar', 'Navigation', 'Content', 'Footer'] as const)
    if (typeof shell[name] !== 'function') throw new TypeError(`Admin Theme ${themeKey} has an invalid ${name} shell slot.`);
}

function validateMenu(menu: AdminMenuDefinition): AdminMenuDefinition {
  if (!menu || typeof menu !== 'object') throw new TypeError('Admin menu is invalid.');
  assertText(menu.page_title, 'Admin menu page title', 160); assertText(menu.menu_title, 'Admin menu title', 80);
  assertCapability(menu.capability); assertSlug(menu.menu_slug, 'Admin menu slug'); assertRoute(menu.href, 'Admin menu href');
  if (menu.parent_slug !== undefined) assertSlug(menu.parent_slug, 'Admin menu parent slug');
  if (menu.icon_url !== undefined && !ASSET_PATTERN.test(menu.icon_url)) throw new TypeError('Admin menu icon URL is invalid.');
  assertPriority(menu.position); return menu;
}

function validateScreen(screen: AdminScreenDefinition): AdminScreenDefinition {
  if (!screen || typeof screen !== 'object') throw new TypeError('Admin screen is invalid.');
  assertArea(screen.area); assertEnum(screen.kind, ['dashboard', 'list', 'editor', 'settings'], 'Admin screen kind'); assertRoute(screen.route, 'Admin screen route'); assertText(screen.title, 'Admin screen title', 160); assertCapability(screen.capability); if (typeof screen.render !== 'function') throw new TypeError(`Admin screen ${screen.key} renderer must be callable.`); return screen;
}

function validateTable(table: AdminTableDefinition): AdminTableDefinition {
  if (!table || typeof table !== 'object') throw new TypeError('Admin table is invalid.');
  assertText(table.label, 'Admin table label', 160); if (!Array.isArray(table.columns) || table.columns.length === 0 || table.columns.length > MAX_COLUMNS) throw new TypeError('Admin table must declare a bounded, non-empty column list.');
  const keys = new Set<string>(); for (const column of table.columns) { assertKey(column.key, 'Admin table column'); assertText(column.label, 'Admin table column label', 120); if (keys.has(column.key)) throw new Error(`Admin table ${table.key} column ${column.key} is registered more than once.`); keys.add(column.key); if (typeof column.render !== 'function') throw new TypeError(`Admin table column ${column.key} renderer must be callable.`); assertPriority(column.priority); }
  return Object.freeze({ ...table, columns: Object.freeze(table.columns.map((column) => Object.freeze({ ...column }))) });
}

function validateEditorPanel(panel: AdminEditorPanelDefinition): AdminEditorPanelDefinition { if (!panel || typeof panel !== 'object') throw new TypeError('Admin editor panel is invalid.'); assertText(panel.title, 'Admin editor panel title', 160); assertPriority(panel.priority); if (typeof panel.render !== 'function') throw new TypeError(`Admin editor panel ${panel.key} renderer must be callable.`); return panel; }
function validateSettingsSection(section: AdminSettingsSectionDefinition): AdminSettingsSectionDefinition { if (!section || typeof section !== 'object') throw new TypeError('Admin settings section is invalid.'); assertText(section.title, 'Admin settings section title', 160); if (section.description !== undefined) assertText(section.description, 'Admin settings section description', 512); assertPriority(section.priority); return section; }
function validateSettingsField(field: AdminSettingsFieldDefinition): AdminSettingsFieldDefinition { if (!field || typeof field !== 'object') throw new TypeError('Admin settings field is invalid.'); assertKey(field.setting_key, 'Admin setting key'); assertText(field.label, 'Admin settings field label', 160); if (field.description !== undefined) assertText(field.description, 'Admin settings field description', 512); assertEnum(field.type, ['text', 'textarea', 'number', 'boolean', 'select', 'url', 'email'], 'Admin settings field type'); if (field.type === 'select' && (!field.options || field.options.length === 0)) throw new TypeError(`Admin settings field ${field.key} select options are required.`); if (field.options) { if (field.options.length > 128) throw new TypeError(`Admin settings field ${field.key} has too many options.`); for (const option of field.options) { if (!option || typeof option !== 'object') throw new TypeError(`Admin settings field ${field.key} has an invalid option.`); assertText(option.value, 'Admin setting option value', 128); assertText(option.label, 'Admin setting option label', 160); } } if (field.validate !== undefined && typeof field.validate !== 'function') throw new TypeError(`Admin settings field ${field.key} validator must be callable.`); return Object.freeze({ ...field, ...(field.options ? { options: Object.freeze(field.options.map((option) => Object.freeze({ ...option }))) } : {}) }); }
function validateAsset(asset: AdminAssetDefinition): AdminAssetDefinition { if (!asset || typeof asset !== 'object') throw new TypeError('Admin asset is invalid.'); assertEnum(asset.kind, ['style', 'script'], 'Admin asset kind'); assertEnum(asset.strategy ?? (asset.kind === 'style' ? 'head' : 'defer'), ['head', 'defer', 'module'], 'Admin asset strategy'); if (!ASSET_PATTERN.test(asset.src)) throw new TypeError(`Admin asset ${asset.key} source is invalid.`); return asset; }

function assertKey(value: string, label: string): void { if (typeof value !== 'string' || !KEY_PATTERN.test(value)) throw new TypeError(`${label} key ${JSON.stringify(value)} is invalid.`); }
function assertOwnedKey(owner: string, value: string, label: string): void { if (typeof value !== 'string' || !NAMESPACED_KEY_PATTERN.test(value) || !value.startsWith(`${owner}.`)) throw new TypeError(`${label} ${JSON.stringify(value)} must be namespaced to Admin Theme ${owner}.`); }
function assertArea(value: AdminThemeArea): void { if (value !== 'site' && value !== 'network' && value !== 'platform') throw new TypeError(`Admin area ${JSON.stringify(value)} is invalid.`); }
function assertSlug(value: string, label: string): void { if (typeof value !== 'string' || !SLUG_PATTERN.test(value)) throw new TypeError(`${label} ${JSON.stringify(value)} is invalid.`); }
function assertRoute(value: string, label: string): void { if (typeof value !== 'string' || !ROUTE_PATTERN.test(value)) throw new TypeError(`${label} ${JSON.stringify(value)} is invalid.`); }
function assertCapability(value: string): void { if (typeof value !== 'string' || !CAPABILITY_PATTERN.test(value)) throw new TypeError(`Admin capability ${JSON.stringify(value)} is invalid.`); }
function assertText(value: string, label: string, max: number): void { if (typeof value !== 'string' || value.trim().length === 0 || value.length > max) throw new TypeError(`${label} is invalid.`); }
function assertPriority(value: number | null | undefined): void { if (value !== undefined && value !== null && (!Number.isSafeInteger(value) || value < -10_000 || value > 10_000)) throw new TypeError('Admin contribution priority is invalid.'); }
function assertEnum<T extends string>(value: unknown, values: readonly T[], label: string): asserts value is T { if (!values.includes(value as T)) throw new TypeError(`${label} ${JSON.stringify(value)} is invalid.`); }
