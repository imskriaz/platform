/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@alumnicommons/ui', '@alumnicommons/api-client', '@alumnicommons/design-tokens'],
  async rewrites() {
    return [
      {
        source: '/api/v1/:path*',
        destination: 'http://localhost:8080/api/v1/:path*',
      },
    ];
  },
};

export default nextConfig;
