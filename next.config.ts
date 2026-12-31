import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Prisma engine binaries must ship with the serverless bundle.
  serverExternalPackages: ["@prisma/client", "prisma"],
  eslint: {
    // builds (Vercel) should not fail on lint nits; run `npm run lint` locally
    ignoreDuringBuilds: true,
  },
  typescript: {
    // keep parity with the parent app: no type-error build failures
    ignoreBuildErrors: true,
  },
  reactStrictMode: true,
};

export default nextConfig;
