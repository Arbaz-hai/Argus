import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  async redirects() {
    // The Vercel frontend lacks FastAPI, WebSockets and the Google callback.
    // Keep all three on the same origin. Local and Docker builds serve Next directly.
    if (process.env.VERCEL_ENV !== "production") return [];
    return [{
      source: "/:path*",
      destination: "https://argus-ai-arbaz.onrender.com/:path*",
      permanent: false,
    }];
  },
};

export default nextConfig;
