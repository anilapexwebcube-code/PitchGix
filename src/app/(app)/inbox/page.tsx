import { Suspense } from "react";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { stageInfo } from "@/lib/deal-stages";
import { Badge, Card, EmptyState, Input, PageHeader, PanelSkeleton, buttonClass, cx, fmtDate } from "@/components/ui";

export const metadata = { title: "Inbox" };
const PAGE = 50;
const TABS = { needs: "Needs reply", unread: "Unread", all: "All", done: "Done" } as const;
type Tab = keyof typeof TABS;
type SP = { tab?: string; q?: string; page?: string };

type Row = {
  contact_id: string; email: string; first_name: string; last_name: string; domain: string;
  last_in: Date; last_out: Date | null; unread: number; n: number; subject: string; snippet: string; price: string | null;
  campaign_id: string | null; campaign: string | null; stage: string | null; done_at: Date | null;
};

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  await requireUser();
  const sp = await searchParams;
  const tab: Tab = sp.tab && sp.tab in TABS ? (sp.tab as Tab) : "needs";
  const q = (sp.q || "").trim();
  const page = Math.max(1, Number(sp.page) || 1);

  const needs = sql`(o.last_out IS NULL OR o.last_out < i.last_in) AND (c.inbox_done_at IS NULL OR c.inbox_done_at < i.last_in)`;
  const filter = {
    needs, unread: sql`i.unread > 0`, all: sql`true`,
    done: sql`NOT ((o.last_out IS NULL OR o.last_out < i.last_in) AND (c.inbox_done_at IS NULL OR c.inbox_done_at < i.last_in))`,
  }[tab];
  const search = q ? sql`AND (c.email ILIKE ${"%" + q + "%"} OR c.domain ILIKE ${"%" + q + "%"} OR c.first_name ILIKE ${"%" + q + "%"})` : sql``;
  const base = sql`
    FROM (SELECT contact_id, max(received_at) AS last_in, count(*) FILTER (WHERE read_at IS NULL)::int AS unread, count(*)::int AS n
          FROM inbound_messages WHERE kind = 'reply' AND contact_id IS NOT NULL GROUP BY contact_id) i
    JOIN contacts c ON c.id = i.contact_id
    LEFT JOIN LATERAL (SELECT max(sent_at) AS last_out FROM messages WHERE contact_id = c.id AND status = 'sent') o ON true`;

  const [list, counts] = await Promise.all([
    db.execute<Row>(sql`
      SELECT c.id AS contact_id, c.email, c.first_name, c.last_name, c.domain, c.inbox_done_at AS done_at,
             i.last_in, i.unread, i.n, o.last_out, li.subject, li.snippet, li.price_mentioned AS price, li.campaign_id, cm.name AS campaign, d.stage
      ${base}
      JOIN LATERAL (SELECT subject, snippet, price_mentioned, campaign_id FROM inbound_messages
                    WHERE contact_id = c.id AND kind = 'reply' ORDER BY received_at DESC LIMIT 1) li ON true
      LEFT JOIN campaigns cm ON cm.id = li.campaign_id
      LEFT JOIN LATERAL (SELECT stage FROM deals WHERE contact_id = c.id ORDER BY created_at DESC LIMIT 1) d ON true
      WHERE ${filter} ${search}
      ORDER BY i.last_in DESC LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`),
    db.execute<{ needs: number; unread: number; all: number; done: number }>(sql`
      SELECT count(*) FILTER (WHERE ${needs})::int AS needs, count(*) FILTER (WHERE i.unread > 0)::int AS unread,
             count(*)::int AS all, count(*) FILTER (WHERE NOT (${needs}))::int AS done ${base}`),
  ]);
  const cnt = counts.rows[0] ?? { needs: 0, unread: 0, all: 0, done: 0 };
  const rows = list.rows;
  const total = cnt[tab];
  const href = (p: Record<string, string | number>) => "/inbox?" + new URLSearchParams({ tab, ...(q ? { q } : {}), ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])) });

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1">
          {(Object.keys(TABS) as Tab[]).map((k) => (
            <Link key={k} href={`/inbox?tab=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
              className={cx("rounded-md px-3 py-1.5 text-sm font-medium", k === tab ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-200")}>
              {TABS[k]} <span className="opacity-60">{cnt[k]}</span>
            </Link>
          ))}
        </div>
        <form className="flex gap-2">
          <input type="hidden" name="tab" value={tab} />
          <Input name="q" defaultValue={q} placeholder="Search email or website" className="w-60" />
        </form>
      </div>
      <Card padded={false}>
        {!rows.length ? (
          <EmptyState title={tab === "needs" ? "You're all caught up" : "No conversations here"}
            description="Replies to your campaigns appear here a few minutes after they arrive. Answer them right here; the reply goes out from the same mailbox, in the same thread." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => {
              const name = [r.first_name, r.last_name].join(" ").trim();
              const st = r.stage ? stageInfo(r.stage) : null;
              return (
                <li key={r.contact_id}>
                  <Link href={`/inbox/${r.contact_id}`} className="flex gap-4 px-5 py-4 hover:bg-slate-50">
                    <span className={cx("mt-2 size-2 shrink-0 rounded-full", r.unread ? "bg-brand-600" : "bg-transparent")} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className={cx("truncate text-sm", r.unread ? "font-semibold text-slate-900" : "font-medium text-slate-700")}>
                          {name || r.email} {name && <span className="font-normal text-slate-400">{r.email}</span>}
                          {r.n > 1 && <span className="ml-1 font-normal text-slate-400">({r.n})</span>}
                        </p>
                        <span className="shrink-0 text-xs tabular-nums text-slate-400">{fmtDate(r.last_in)}</span>
                      </div>
                      <p className={cx("truncate text-sm", r.unread ? "text-slate-800" : "text-slate-600")}>{r.subject || "(no subject)"}</p>
                      <p className="truncate text-sm text-slate-500">{r.snippet}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {st && <span className={cx("rounded-full px-2 py-0.5 text-[11px] font-medium", st.tone)}>{st.label}</span>}
                        {r.price && <Badge tone="blue">Price: {r.price}</Badge>}
                        {r.campaign && <Badge tone="gray">{r.campaign}</Badge>}
                        {r.last_out && r.last_out > r.last_in && <Badge tone="green">You replied</Badge>}
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {total > PAGE && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm">
            <span className="text-slate-500">Page {page} of {Math.ceil(total / PAGE)}</span>
            <div className="flex gap-2">
              {page > 1 && <Link className={buttonClass("secondary", "sm")} href={href({ page: page - 1 })}>Previous</Link>}
              {page * PAGE < total && <Link className={buttonClass("secondary", "sm")} href={href({ page: page + 1 })}>Next</Link>}
            </div>
          </div>
        )}
      </Card>
      <p className="mt-3 text-xs text-slate-500">
        Also found in your mailboxes: <Link href="/replies?kind=auto_reply" className="underline">auto-replies</Link> · <Link href="/replies?kind=unsubscribe" className="underline">stop requests</Link> · <Link href="/replies?kind=bounce" className="underline">bounces</Link>
      </p>
    </>
  );
}

export default function InboxPage({ searchParams }: PageProps<"/inbox">) {
  return (
    <>
      <PageHeader title="Inbox" description="Every reply to your campaigns, from all connected mailboxes, in one place." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body searchParams={searchParams as Promise<SP>} /></Suspense>
    </>
  );
}
