// Search and share metadata for the public pages (home, free tools, pricing, policies): indexable, a canonical address,
// and Open Graph / X preview tags with the share image. The signed-in app stays noindex (root layout).
import type { Metadata } from "next";

/** The public address: APP_URL, else Vercel's production address, else local. */
export const SITE_URL = (
  process.env.APP_URL
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")
  || "http://localhost:3000"
).replace(/\/+$/, "");

/** Every public page, for sitemap.xml. */
export const PUBLIC_PAGES = [
  { path: "/home", priority: 1 },
  { path: "/free-tools", priority: 0.9 },
  { path: "/pricing", priority: 0.9 },
  { path: "/gbp-suspension-checker", priority: 0.8 },
  { path: "/ai-review-response-generator", priority: 0.8 },
  { path: "/google-review-link", priority: 0.8 },
  { path: "/meta-tag-generator", priority: 0.8 },
  { path: "/help", priority: 0.7 },
  { path: "/privacy", priority: 0.3 },
  { path: "/terms", priority: 0.3 },
  { path: "/contact", priority: 0.5 },
] as const;

const SHARE_IMAGE = { url: "/brand/og.png", width: 1200, height: 630, alt: "PitchGix: outreach and local SEO workspace" };

/** `title` gets " · PitchGix" from the root layout unless `absolute` is set. */
export function publicMeta(o: { title: string; description: string; path: (typeof PUBLIC_PAGES)[number]["path"] | `/help/${string}`; absolute?: boolean }): Metadata {
  const full = o.absolute ? o.title : `${o.title} · PitchGix`;
  return {
    title: o.absolute ? { absolute: o.title } : o.title,
    description: o.description,
    alternates: { canonical: o.path },
    robots: { index: true, follow: true },
    openGraph: { type: "website", siteName: "PitchGix", title: full, description: o.description, url: o.path, images: [SHARE_IMAGE], locale: "en_IN" },
    twitter: { card: "summary_large_image", title: full, description: o.description, images: [SHARE_IMAGE.url] },
  };
}
