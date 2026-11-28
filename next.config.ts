import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Keep Turbopack's workspace boundary inside this standalone app rather than
  // discovering the parent KHARI project and its lockfile.
  turbopack: { root: process.cwd() }
};
export default nextConfig;
