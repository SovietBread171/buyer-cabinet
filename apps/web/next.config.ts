import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Общий пакет с доменной логикой подключается как TypeScript-исходник.
  transpilePackages: ['@buyer-cabinet/shared'],
  reactStrictMode: true,
  poweredByHeader: false,
  // Разрешаем открывать дев-сервер и по 127.0.0.1, и по localhost.
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
};

export default nextConfig;
