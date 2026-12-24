import type { MetadataRoute } from "next";
import { GUIDES } from "@/lib/help";
import { PUBLIC_PAGES, SITE_URL } from "@/lib/public-meta";

// /sitemap.xml: the public pages only (the app is behind sign-in).
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = [...PUBLIC_PAGES, ...GUIDES.map((g) => ({ path: `/help/${g.slug}`, priority: 0.5 }))];
  return pages.map((p) => ({ url: `${SITE_URL}${p.path}`, changeFrequency: "weekly", priority: p.priority }));
}
