import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Общий пакет с доменной логикой подключается как TypeScript-исходник.
  transpilePackages: ['@buyer-cabinet/shared'],
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
