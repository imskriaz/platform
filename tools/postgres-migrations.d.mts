export function requiredMigrationVersions(directories: string[]): Promise<string[]>;
export function applyMigrations(
  client: { query(sql: string, values?: unknown[]): Promise<unknown> },
  directories: string[],
  options?: Record<string, unknown>,
): Promise<void>;
