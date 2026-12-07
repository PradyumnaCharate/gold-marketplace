import type { NextConfig } from "next";

// A local backend (development, or the scratch end-to-end stack) serves uploads from its own port: allow that host only when API_URL is loopback.
const api = (() => {
  try {
    return new URL(process.env.API_URL || "http://localhost:4000");
  } catch {
    return null;
  }
})();
const localApi = api && ["localhost", "127.0.0.1"].includes(api.hostname) ? api : null;

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async rewrites() {
    // the sitemap index lives in a route handler; sitemap.ts serves the chunks at /sitemap/[id].xml
    return { beforeFiles: [{ source: "/sitemap.xml", destination: "/sitemap-index.xml" }], afterFiles: [], fallback: [] };
  },
  async headers() {
    // self-hosted MediaPipe runtime and models (quick preview): large, rarely change
    return [{ source: "/mediapipe/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] }];
  },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "*.storage.onantryk.com" },
      ...(localApi ? [{ protocol: "http" as const, hostname: localApi.hostname, port: localApi.port || "80", pathname: "/uploads/**" }] : []),
    ],
    // uploads served by a local backend live on a loopback address
    dangerouslyAllowLocalIP: !!localApi,
  },
};

export default nextConfig;
