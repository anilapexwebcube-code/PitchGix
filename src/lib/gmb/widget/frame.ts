// Which websites may show an audit widget in a frame: read by the proxy for /embed/audit/<key>.
// A minute's cache, so a busy page does not ask the database on every view.
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { makeCsp } from "@/lib/csp";

const cache = new Map<string, { at: number; value: string }>();

/** The page's Content-Security-Policy: frame-ancestors lists the widget's websites, or any https site when none is set. */
export async function widgetCsp(key: string): Promise<string> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  let sites: string[] = [];
  if (/^[A-Za-z0-9_-]{16,64}$/.test(key)) {
    const [w] = await db.select({ sites: t.auditWidgets.allowedSites }).from(t.auditWidgets).where(eq(t.auditWidgets.publicKey, key)).limit(1);
    // only clean origins were saved; checked again so nothing odd reaches the header
    sites = (w?.sites ?? []).filter((s) => /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(s));
  }
  // the app itself, for the owner's preview
  const value = makeCsp({ frameAncestors: ["'self'", ...(sites.length ? sites : ["https:"])].join(" ") });
  if (cache.size > 500) cache.clear();
  cache.set(key, { at: Date.now(), value });
  return value;
}
