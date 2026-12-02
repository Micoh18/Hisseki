import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@hisseki/sdk"],
  serverExternalPackages: ["@stellar/stellar-sdk"],
};

export default nextConfig;
