import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// Content Security Policy. Next.js needs inline scripts for page data, so script-src allows
// 'unsafe-inline' but no other origin; everything that renders untrusted HTML (email previews)
// is in a sandboxed frame. Images may come from any https host (images inside emails).
const makeCsp = (extra: { connect?: string; worker?: string } = {}) => [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self'${extra.connect ? " " + extra.connect : ""}${isDev ? " ws: wss:" : ""}`,
  ...(extra.worker ? [`worker-src ${extra.worker}`] : []),
  "frame-src 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com https://login.microsoftonline.com",
  "manifest-src 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");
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
  // the PDF route starts headless Chromium; its compressed build is read from disk at run time
  outputFileTracingIncludes: { "/api/gmb/pdf": ["./node_modules/@sparticuz/chromium/bin/**"],
    "/api/gmb/docx": ["./node_modules/@sparticuz/chromium/bin/**"],
    "/api/gmb/grid-pdf": ["./node_modules/@sparticuz/chromium/bin/**"] },
  // Landing page photos (Unsplash License: free to use).
  images: { remotePatterns: [{ protocol: "https", hostname: "images.unsplash.com", pathname: "/photo-*" }] },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }, { source: "/home", headers: landingHeaders }];
  },
  // the two old extension pages became one
  async redirects() {
    return [
      { source: "/gmb/extension", destination: "/extension", permanent: true },
      { source: "/reply-desk/extension", destination: "/extension", permanent: true },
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
