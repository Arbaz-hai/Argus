import type { NextConfig } from "next";

const backend = "https://argus-ai-arbaz.onrender.com";
const onVercel = process.env.VERCEL === "1";

const nextConfig: NextConfig = {
  output: "standalone",
  // Keep page, assets and bundled examples on the CDN even when the API sleeps.
  env: onVercel ? { NEXT_PUBLIC_API_BASE_URL: "", NEXT_PUBLIC_ARGUS_BACKEND: backend } : {},
  async rewrites() {
    return onVercel ? [{source: "/api/:path*", destination: backend + "/api/:path*"}] : [];
  },
  async redirects() {
    // The Google client and secure session cookie belong to the API origin.
    return onVercel ? [{source: "/account", destination: backend + "/account", permanent: false}] : [];
  },
};
export default nextConfig;
