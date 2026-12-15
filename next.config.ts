import type { NextConfig } from "next";
import pkg from "./package.json" with { type: "json" };

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "/setchi";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath: basePath || undefined,
  assetPrefix: basePath ? `${basePath}/` : undefined,
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_APP_VERSION: pkg.version },
};

export default nextConfig;
