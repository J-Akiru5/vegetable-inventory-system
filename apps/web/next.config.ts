import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@vis/db", "@vis/ui"],
  poweredByHeader: false,
};

export default nextConfig;
