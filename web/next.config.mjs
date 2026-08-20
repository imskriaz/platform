/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  cacheMaxMemorySize: 16 * 1024 * 1024,
  transpilePackages: ['@alumnicommons/api', '@alumnicommons/ui', '@alumnicommons/api-client', '@alumnicommons/design-tokens'],
  experimental: {
    // TypeScript 7 provides a CLI but intentionally no compiler API.
    useTypeScriptCli: true,
  },
  // Dev-server origin protection: allow the real Site domains that Caddy
  // forwards to this process (production builds are unaffected).
  allowedDevOrigins: [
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
