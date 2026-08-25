/** @param {NodeJS.ProcessEnv | Record<string, string | undefined>} environment */
export function createNextConfig(environment = process.env) {
  /** @type {import('next').NextConfig} */
  const nextConfig = {
    distDir: environment.NEXT_DIST_DIR || '.next',
    typescript: {
      tsconfigPath: environment.NEXT_TSCONFIG_PATH || 'tsconfig.json',
      // Type checking is a cached Turbo prerequisite for production builds.
      ignoreBuildErrors: true,
    },
    cacheMaxMemorySize: 16 * 1024 * 1024,
    transpilePackages: [
      '@alumnicommons/api',
      '@alumnicommons/ui',
      '@alumnicommons/api-client',
      '@alumnicommons/theme-alumnicommons',
      '@alumnicommons/field',
    ],
    experimental: {
      // Keep Next on the CLI path; the repository runs the authoritative check-types task first.
      useTypeScriptCli: true,
    },
    // Dev-server origin protection for the canonical development Site domains.
    allowedDevOrigins: [
      'localhost',
      'alumnicommons.localhost',
      'my.ateb.localhost',
      'www.ateb.localhost',
      'my.tecnaa.localhost',
      'www.tecnaa.localhost',
      'myn.atebd.com',
      'new.atebd.com',
      'myn.tecnaa.org',
      'new.tecnaa.org',
      'new.alumnicommons.com',
    ],
    async headers() {
      return [
        {
          source: '/:sitePath*/login',
          headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
        },
      ];
    },
  };

  return nextConfig;
}

export default createNextConfig();
