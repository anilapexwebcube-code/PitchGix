// The Content Security Policy, shared by next.config.ts (every page) and the proxy (the audit widget page,
// which other websites may show in a frame).
const isDev = process.env.NODE_ENV !== "production";

// Google Tag Manager and the Google Analytics tags in it (src/components/analytics.tsx, public pages only).
const GTM_SCRIPT = "https://*.googletagmanager.com";
const GTM_CONNECT = "https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://*.googletagmanager.com https://*.g.doubleclick.net https://www.google.com";

// Content Security Policy. Next.js needs inline scripts for page data, so script-src allows
// 'unsafe-inline' and, for Google Tag Manager, Google's tag host only; everything that renders untrusted HTML (email previews)
// is in a sandboxed frame. Images may come from any https host (images inside emails).
export const makeCsp = (extra: { connect?: string; worker?: string; frameAncestors?: string } = {}) => [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${GTM_SCRIPT}${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${GTM_CONNECT}${extra.connect ? " " + extra.connect : ""}${isDev ? " ws: wss:" : ""}`,
  ...(extra.worker ? [`worker-src ${extra.worker}`] : []),
  "frame-src 'self'",
  `frame-ancestors ${extra.frameAncestors ?? "'none'"}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com https://login.microsoftonline.com",
  "manifest-src 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");
