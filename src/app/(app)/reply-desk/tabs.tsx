import Link from "next/link";
import { count, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { listedFor } from "@/lib/reply-desk";
import { owned, type Viewer } from "@/lib/scope";
import { cx } from "@/components/ui";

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
    <nav aria-label="Reply Desk" className="mb-4 flex flex-wrap gap-1.5">
      {tabs.map((x) => (
        <Link key={x.key} href={x.href} aria-current={x.key === active ? "page" : undefined}
          className={cx("pgx-press inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-[0.8125rem] font-medium",
            x.key === active ? "border-ink bg-ink text-ink-fg" : "border-slate-300 bg-surface text-slate-600 hover:border-slate-400 hover:text-slate-900")}>
          {x.label} {x.n !== null && <span className="tabular-nums opacity-70">{x.n}</span>}
        </Link>
      ))}
    </nav>
  );
}
