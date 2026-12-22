import type { MetadataRoute } from "next";
import { PUBLIC_PAGES, SITE_URL } from "@/lib/public-meta";

// /sitemap.xml: the public pages only (the app is behind sign-in).
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.map((p) => ({ url: `${SITE_URL}${p.path}`, changeFrequency: "weekly", priority: p.priority }));
}
