import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Solana wallet adapters pull in node-only deps; keep them out of the server bundle
  serverExternalPackages: [],
};

export default nextConfig;
