export function requiredMigrationVersions(directories: string[]): Promise<string[]>;
export function migrationVersion(fileName: string): number | undefined;
export function migrationSQL(source: string): string;
export function migrationChecksum(sql: string): string;
export function applyMigrations(
  client: { query(sql: string, values?: unknown[]): Promise<unknown> },
  directories: string[],
  options?: Record<string, unknown>,
): Promise<void>;
