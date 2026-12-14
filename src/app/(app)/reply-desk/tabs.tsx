import Link from "next/link";
import { count } from "drizzle-orm";
import { db, t } from "@/db";
import { visibleTo } from "@/lib/reply-desk";
import { cx } from "@/components/ui";

/** "Saved replies | Team Knowledge" switch at the top of both Reply Desk pages. */
export async function DeskTabs({ userId, active }: { userId: string; active: "replies" | "knowledge" }) {
  const [[r], [k]] = await Promise.all([
    db.select({ n: count() }).from(t.savedReplies).where(visibleTo(userId)),
    db.select({ n: count() }).from(t.knowledgeFacts),
  ]);
  const tabs = [
    { key: "replies", href: "/reply-desk", label: "Saved replies", n: r.n },
    { key: "knowledge", href: "/reply-desk/knowledge", label: "Team Knowledge", n: k.n },
  ] as const;
  return (
    <nav aria-label="Reply Desk" className="mb-4 flex flex-wrap gap-1.5">
      {tabs.map((x) => (
        <Link key={x.key} href={x.href} aria-current={x.key === active ? "page" : undefined}
          className={cx("pgx-press inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium",
            x.key === active ? "border-ink bg-ink text-ink-fg" : "border-slate-300 bg-surface text-slate-600 hover:border-slate-400 hover:text-slate-900")}>
          {x.label} <span className="tabular-nums opacity-70">{x.n}</span>
        </Link>
      ))}
    </nav>
  );
}
