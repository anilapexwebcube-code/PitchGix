// The title of a report page: what the client's browser tab shows, and the title inside the PDF made from it.
import "server-only";
import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { db, t } from "@/db";
import { isReportHost } from "@/lib/share-links/domain";
import type { Brand } from "./rules";
import { brandOf, brandTextOf } from "./store";

type Key = { id?: string; token?: string };
const { gmbAudits: A, gmbClients: C, gmbDeepAudits: D, gridScans: G, siteRuns: R, siteProjects: P, rankTrackers: K } = t;

/** Whose report it is, the same person reportBy() is asked for on the page itself. */
const OWNER = {
  audit: (k: Key) => db.select({ id: C.createdBy }).from(A).innerJoin(C, eq(C.id, A.clientId)).where(k.id ? eq(A.id, k.id) : eq(A.shareToken, k.token!)).limit(1),
  deep: (k: Key) => db.select({ id: D.createdBy }).from(D).where(k.id ? eq(D.id, k.id) : eq(D.shareToken, k.token!)).limit(1),
  grid: (k: Key) => db.select({ id: G.createdBy }).from(G).where(k.id ? eq(G.id, k.id) : eq(G.shareToken, k.token!)).limit(1),
  site: (k: Key) => db.select({ id: P.createdBy }).from(R).innerJoin(P, eq(P.id, R.projectId)).where(k.id ? eq(R.id, k.id) : eq(R.shareToken, k.token!)).limit(1),
  rank: (k: Key) => db.select({ id: K.ownerId }).from(K).where(k.id ? eq(K.id, k.id) : eq(K.shareToken, k.token!)).limit(1),
};

// a plain grey page, for a report that shows no name of ours
const PLAIN_ICON = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="6" y="3" width="20" height="26" rx="3" fill="#64748b"/><path d="M11 11h10M11 16h10M11 21h6" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>');

/** The title and tab icon of a page from this sender: their name instead of the platform's, and nothing of ours when they hide it. */
export async function brandedMeta(title: string, b: Brand, ownerId: string): Promise<Pick<Metadata, "title" | "icons">> {
  const t = b.name || b.hide ? { absolute: [title, b.name].filter(Boolean).join(" · ") } : title;
  if (!b.hide) return { title: t };
  const { logo } = await brandOf(ownerId);
  // a wide logo cannot be read at the size of a tab icon
  return { title: t, icons: { icon: logo && logo.width <= logo.height * 1.5 ? logo.src : PLAIN_ICON } };
}

/**
 * "Local SEO audit · Agency name" when the sender set a name, else the usual title with the platform's name.
 * On a print page pass an id only after its signature was checked: an id alone must not tell whose report it is.
 */
export async function reportMeta(title: string, kind: keyof typeof OWNER, find: { id?: string; token?: string }): Promise<Metadata> {
  const usual: Metadata = { title, robots: { index: false, follow: false } };
  try {
    const [owner] = find.id || /^[A-Za-z0-9_-]{20,64}$/.test(find.token ?? "") ? await OWNER[kind](find) : [];
    if (owner?.id) return { ...usual, ...await brandedMeta(title, await brandTextOf(owner.id), owner.id) };
    // a link that opens nothing, on somebody's own domain: no name of ours there either
    return await isReportHost((await headers()).get("host")) ? { ...usual, title: { absolute: title }, icons: { icon: PLAIN_ICON } } : usual;
  } catch (e) {
    console.error("[report brand] title", e);
    return usual;
  }
}
