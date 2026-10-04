export type TenancyConfiguration = Readonly<{ multisite: boolean }>;

/** Deployment mode never grants permissions or replaces database Site data. */
export function tenancyConfiguration(environment: NodeJS.ProcessEnv = process.env): TenancyConfiguration {
  const mode = environment.MULTISITE ?? 'false';
  if (mode !== 'true' && mode !== 'false') throw new Error('MULTISITE must be true or false.');
  return Object.freeze({ multisite: mode === 'true' });
}
