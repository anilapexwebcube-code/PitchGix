import type { NextConfig } from "next";
import { makeCsp } from "./src/lib/csp";

const csp = makeCsp();
const PERMISSIONS = (geo: string) => `camera=(), microphone=(), geolocation=${geo}, payment=(), usb=()`;

// The public landing page (/home) only: its 3D map loads tiles from OpenFreeMap (connect-src),
// MapLibre runs its map worker from a blob: URL, and "Use my location" needs geolocation.
// These later entries override the same keys of the site-wide headers for /home alone.
const landingHeaders = [
  { key: "Content-Security-Policy", value: makeCsp({ connect: "https://tiles.openfreemap.org", worker: "'self' blob:" }) },
  { key: "Permissions-Policy", value: PERMISSIONS("(self)") },
];

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: PERMISSIONS("()") },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Routes that start headless Chromium (src/lib/pdf.ts): its compressed build is read from disk at run
  // time, so Vercel only ships it with the routes listed here. Add every new PDF or picture route.
  outputFileTracingIncludes: Object.fromEntries([
    "/api/gmb/pdf", "/api/gmb/docx", "/api/gmb/grid-pdf", "/api/gmb/site-pdf", "/api/gmb/deep-pdf", "/api/gmb/deep-docx", "/api/gmb/rank-pdf", "/api/link-campaigns/*/reports/*", "/api/gmb/suspension-check/download", "/r/post-image/*",
  ].map((route) => [route, ["./node_modules/@sparticuz/chromium/bin/**"]])),
  // Landing page photos (Unsplash License: free to use).
  images: { remotePatterns: [{ protocol: "https", hostname: "images.unsplash.com", pathname: "/photo-*" }] },
  async headers() {
    return [
      // every page but the audit widget, which other websites show in a frame (src/proxy.ts sends its CSP)
      { source: "/:path((?!embed/).*)", headers: securityHeaders },
      { source: "/embed/:path*", headers: securityHeaders.filter((h) => h.key !== "Content-Security-Policy" && h.key !== "X-Frame-Options") },
      { source: "/home", headers: landingHeaders },
    ];
  },
  // the two old extension pages became one
  async redirects() {
    return [
      { source: "/gmb/extension", destination: "/extension", permanent: true },
      { source: "/reply-desk/extension", destination: "/extension", permanent: true },
      // notifications and bookmarks from when the Credits page was in Link Building
      { source: "/link-building/credits", destination: "/credits", permanent: false },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
