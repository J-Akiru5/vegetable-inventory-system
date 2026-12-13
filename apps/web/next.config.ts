import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@vis/db", "@vis/ui"],
  poweredByHeader: false,
  // Keep the Postgres driver out of the server bundle. Next.js already
  // externalizes `pg` by default; declaring it here keeps the Supabase
  // runtime requirement explicit.
  serverExternalPackages: ["pg", "exceljs"],
  // The hosted deployment uses Supabase Postgres. Never trace the local
  // SQLite database into a deployment, whether the build starts from the
  // app directory or from the workspace root.
  outputFileTracingExcludes: {
    "/*": ["./data/**/*", "../../data/**/*"],
    "next-server": ["./data/**/*", "../../data/**/*"],
  },
};

export default nextConfig;
