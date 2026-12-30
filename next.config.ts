import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  devIndicators: false,
  // Bundle the SQLite seed database (db/opcha.db) into the serverless output
  // so the API routes can hydrate a writable copy in /tmp on Vercel.
  outputFileTracingIncludes: {
    "/api/**": ["./db/**"],
    "/": ["./db/**"],
  },
};

export default nextConfig;
