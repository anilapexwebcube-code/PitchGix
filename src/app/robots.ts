import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/public-meta";

// /robots.txt. The signed-in app answers visitors with the sign-in page and is noindex anyway; links that
// carry secret tokens (reports, email links) and the APIs are kept out of crawlers' way.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/", "/r/post-image/"], disallow: ["/api/", "/r/", "/t/", "/u/", "/embed/"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
