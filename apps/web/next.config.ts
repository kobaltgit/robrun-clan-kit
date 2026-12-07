import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: process.platform === "win32" ? undefined : "standalone",
  transpilePackages: ["@robrun/shared", "@robrun/db"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
