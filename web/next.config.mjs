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
    // Keep production responses compressed. Next fingerprints and caches its
    // static assets using its built-in production policy.
    compress: true,
    poweredByHeader: false,
    async headers() {
      return [
        {
          source: '/:sitePath*/login',
          headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
        },
      ];
    },
    transpilePackages: [
      '@platform/api',
      '@platform/ui',
      '@platform/api-client',
      '@platform/theme-community',
      '@platform/field',
    ],
    experimental: {
      // Keep Next on the CLI path; the repository runs the authoritative check-types task first.
      useTypeScriptCli: true,
      // lucide-react is imported by many client workspaces. Import only the
      // icons referenced by each module instead of retaining the package barrel.
      optimizePackageImports: ['lucide-react'],
    },
    // Dev-server origin protection for the canonical development Site domains.
    allowedDevOrigins: [
      'localhost',
      'platform.localhost',
      'my.ateb.localhost',
      'www.ateb.localhost',
      'my.tecnaa.localhost',
      'www.tecnaa.localhost',
      'myn.atebd.com',
      'new.atebd.com',
      'myn.tecnaa.org',
      'new.tecnaa.org',
      'new.platform.com',
    ],
  };

  return nextConfig;
}

export default createNextConfig();
