/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@alumnicommons/ui', '@alumnicommons/api-client', '@alumnicommons/design-tokens'],
  experimental: {
    // TypeScript 7 provides a CLI but intentionally no compiler API.
    useTypeScriptCli: true,
  },
  // /api/v1/* is proxied by src/app/api/v1/[[...path]]/route.ts, which preserves
  // the original Host header so the API tenancy middleware resolves the tenant
  // domain (a plain next.config rewrite replaces Host with the destination host).
  // Dev-server origin protection: allow the real tenant domains that reach this
  // dev process through the Cloudflare tunnel (production builds are unaffected).
  allowedDevOrigins: [
    'myn.atebd.com',
    'new.atebd.com',
    'myn.tecnaa.org',
    'new.tecnaa.org',
    'new.alumnicommons.com',
  ],
};

export default nextConfig;
