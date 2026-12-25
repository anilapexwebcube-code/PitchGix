import Link from "next/link";
import { count, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { listedFor } from "@/lib/reply-desk";
import { owned, type Viewer } from "@/lib/scope";

/** "Saved replies | Knowledge | Ask" switch at the top of the Reply Desk pages. */
export async function DeskTabs({ viewer, active }: { viewer: Viewer; active: "replies" | "knowledge" | "ask" | "extension" }) {
  const [[r], [k], [a]] = await Promise.all([
    db.select({ n: count() }).from(t.savedReplies).where(listedFor(viewer)),
    db.select({ n: count() }).from(t.knowledgeFacts).where(owned(viewer, t.knowledgeFacts.createdBy)),
    db.select({ n: count() }).from(t.deskQueries).where(eq(t.deskQueries.userId, viewer.id)),
  ]);
  const tabs = [
    { key: "replies", href: "/reply-desk", label: "Saved replies", n: r.n },
    { key: "knowledge", href: "/reply-desk/knowledge", label: "Knowledge", n: k.n },
    { key: "ask", href: "/reply-desk/ask", label: "Ask", n: a.n },
    { key: "extension", href: "/extension", label: "Extension", n: null },
  ] as const;
  return (
    <nav aria-label="Get Replies" className="pgx-seg mb-4">
      {tabs.map((x) => (
        <Link key={x.key} href={x.href} aria-current={x.key === active ? "page" : undefined}>
          {x.label} {x.n !== null && <span className="pgx-seg-n">{x.n}</span>}
        </Link>
      ))}
    </nav>
  );
}
