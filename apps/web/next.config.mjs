/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@alumnicommons/ui', '@alumnicommons/api-client', '@alumnicommons/design-tokens'],
  experimental: {
    // TypeScript 7 provides a CLI but intentionally no compiler API.
    useTypeScriptCli: true,
  },
  async rewrites() {
    const apiInternalUrl = process.env.API_INTERNAL_URL
      || `http://localhost:${process.env.API_PORT || '8080'}`;
    return [
      {
        source: '/api/v1/:path*',
        destination: `${apiInternalUrl}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
