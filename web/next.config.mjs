/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  cacheMaxMemorySize: 16 * 1024 * 1024,
  transpilePackages: [
    '@alumnicommons/api',
    '@alumnicommons/ui',
    '@alumnicommons/api-client',
    '@alumnicommons/design-tokens',
    '@alumnicommons/field-engine',
  ],
  experimental: {
    // TypeScript 7 provides a CLI but intentionally no compiler API.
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

export default nextConfig;
