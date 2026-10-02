export const PLUGIN_SQL_RELATIONS: readonly string[];
export function isAllowedPluginSql(sql: string, allowedRelations?: readonly string[]): boolean;
export function preparePluginSql(sql: string, allowedRelations?: readonly string[]): string;
