import Form from "next/form";
import { Suspense } from "react";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireTool } from "@/lib/auth";
import { nameOwners, ownersFor, viewAs } from "@/lib/owners";
import { Initials, OwnerFilter, OwnerInput, UserName } from "@/components/owner";
import { stageInfo } from "@/lib/deal-stages";
import { NEEDS_REPLY, inboxBase, inboxScope } from "@/lib/inbox-queries";
import { htmlToText } from "@/lib/template";
import { INTENT_LABEL, PRIORITIES, PRIORITY_LABEL, PRIORITY_TONE } from "@/lib/ai-labels";
import type { ReplyIntent, ReplyPriority } from "@/db/schema";
import { Icon } from "@/components/icons";
import { Badge, Card, EmptyState, Input, PageHeader, PanelSkeleton, buttonClass, cx, fmtDate } from "@/components/ui";
import { PersonCard } from "@/components/person-card";

export const metadata = { title: "Inbox" };
const AVATAR = ["bg-brand-50 text-brand-700", "bg-violet-50 text-violet-700", "bg-emerald-50 text-emerald-700", "bg-amber-50 text-amber-800", "bg-sky-50 text-sky-700", "bg-red-50 text-red-700"];
const PAGE = 50;
const TABS = { needs: "Needs reply", unread: "Unread", all: "All", sent: "Sent, no answer yet", done: "Done" } as const;
type Tab = keyof typeof TABS;
type SP = { tab?: string; q?: string; page?: string; pri?: string; sort?: string; by?: string };

type Row = {
  contact_id: string; email: string; first_name: string; last_name: string; domain: string;
  last_in: Date | null; last_at: Date; last_out: Date | null; unread: number; n: number; subject: string; snippet: string; price: string | null;
  campaign_id: string | null; campaign: string | null; stage: string | null; done_at: Date | null;
  written: "sent" | "bounced" | null; priority: ReplyPriority | null; intent: ReplyIntent | null; owner_id: string | null;
};

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const sp = await searchParams;
  const tab: Tab = sp.tab && sp.tab in TABS ? (sp.tab as Tab) : "needs";
  const q = (sp.q || "").trim();
  const page = Math.max(1, Number(sp.page) || 1);
  // someone who has not answered has no reply to rank
  const pri = tab === "sent" ? "" : sp.pri === "none" || PRIORITIES.includes(sp.pri as ReplyPriority) ? sp.pri! : "";
  const byPriority = sp.sort === "priority";

  const needs = NEEDS_REPLY;
  const filter = {
    needs, unread: sql`i.unread > 0`, all: sql`true`, sent: sql`i.last_in IS NULL`,
    done: sql`NOT ((o.last_out IS NULL OR o.last_out < i.last_in) AND (c.inbox_done_at IS NULL OR c.inbox_done_at < i.last_in))`,
  }[tab];
  const search = q ? sql`AND (c.email ILIKE ${"%" + q + "%"} OR c.domain ILIKE ${"%" + q + "%"} OR c.first_name ILIKE ${"%" + q + "%"})` : sql``;
  // a user's inbox is the replies of their own contacts in their own mailboxes
  const owners = await ownersFor(user, sp.by), v = viewAs(user, owners);
  const base = inboxBase(v, undefined, true), mine = inboxScope(v);
  const priFilter = !pri ? sql`` : pri === "none" ? sql`AND i.last_in IS NOT NULL AND li.ai IS NULL` : sql`AND li.ai->>'priority' = ${pri}`;
  const order = byPriority
    ? sql`ORDER BY CASE li.ai->>'priority' WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 WHEN 'low' THEN 4 ELSE 3 END, i.last_at DESC`
    : sql`ORDER BY i.last_at DESC`;

  const [list, counts] = await Promise.all([
    db.execute<Row>(sql`
      SELECT c.id AS contact_id, c.email, c.first_name, c.last_name, c.domain, c.inbox_done_at AS done_at, c.created_by AS owner_id,
             i.last_in, i.last_at, i.unread, i.n, o.last_out, coalesce(li.subject, w.subject) AS subject, coalesce(li.snippet, left(w.body_html, 2000)) AS snippet, w.status AS written, li.price_mentioned AS price, li.campaign_id, cm.name AS campaign, d.stage,
             li.ai->>'priority' AS priority, li.ai->>'intent' AS intent
      ${base}
      LEFT JOIN LATERAL (SELECT subject, snippet, price_mentioned, campaign_id, ai FROM inbound_messages
                    WHERE contact_id = c.id AND kind = 'reply' ${mine.inbound} ORDER BY received_at DESC LIMIT 1) li ON true
      LEFT JOIN LATERAL (SELECT subject, body_html, status FROM messages
                         WHERE i.last_in IS NULL AND contact_id = c.id AND sent_by_user_id IS NOT NULL AND status IN ('sent', 'bounced') ${mine.sent} ORDER BY sent_at DESC LIMIT 1) w ON true
      LEFT JOIN campaigns cm ON cm.id = li.campaign_id
      LEFT JOIN LATERAL (SELECT stage FROM deals WHERE contact_id = c.id ${mine.deal} ORDER BY created_at DESC LIMIT 1) d ON true
      WHERE ${filter} ${search} ${priFilter}
      ${order} LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`),
    db.execute<{ needs: number; unread: number; all: number; sent: number; done: number }>(sql`
      SELECT count(*) FILTER (WHERE ${needs})::int AS needs, count(*) FILTER (WHERE i.unread > 0)::int AS unread,
             count(*)::int AS all, count(*) FILTER (WHERE i.last_in IS NULL)::int AS sent, count(*) FILTER (WHERE NOT (${needs}))::int AS done ${base}`),
  ]);
  const cnt = counts.rows[0] ?? { needs: 0, unread: 0, all: 0, sent: 0, done: 0 };
  const rows = list.rows;
  await nameOwners(owners, rows.map((r) => r.owner_id));
  const total = pri
    ? (await db.execute<{ n: number }>(sql`
        SELECT count(*)::int AS n ${base}
        JOIN LATERAL (SELECT ai FROM inbound_messages WHERE contact_id = c.id AND kind = 'reply' ${mine.inbound} ORDER BY received_at DESC LIMIT 1) li ON true
        WHERE ${filter} ${search} ${priFilter}`)).rows[0]?.n ?? 0
    : cnt[tab];
  const keep = { tab, ...(q ? { q } : {}), ...(pri ? { pri } : {}), ...(byPriority ? { sort: "priority" } : {}), ...(owners?.param ? { by: owners.param } : {}) } as Record<string, string>;
  const href = (p: Record<string, string | number>) => {
    const all: Record<string, string> = { ...keep, ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])) };
    return "/inbox?" + new URLSearchParams(Object.fromEntries(Object.entries(all).filter(([, v]) => v !== "")));
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter" className="pgx-seg">
          {(Object.keys(TABS) as Tab[]).map((k) => (
            <Link key={k} href={href({ tab: k })} aria-current={k === tab ? "true" : undefined}>
              {TABS[k]} <span className="pgx-seg-n">{cnt[k]}</span>
            </Link>
          ))}
        </nav>
        <Form action="/inbox" className="flex gap-2" role="search">
          <input type="hidden" name="tab" value={tab} />
          <OwnerInput owners={owners} />
          {pri && <input type="hidden" name="pri" value={pri} />}
          {byPriority && <input type="hidden" name="sort" value="priority" />}
          <Input name="q" defaultValue={q} aria-label="Search the inbox" placeholder="Search email or website" className="w-64" />
        </Form>
      </div>
      {tab !== "sent" && <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.8125rem]">
        <span className="flex flex-wrap items-center gap-1.5">
          <span id="by-priority" className="text-slate-500">Priority</span>
          <span role="group" aria-labelledby="by-priority" className="pgx-seg pgx-seg-sm">
          {[["", "Any"], ...PRIORITIES.map((p) => [p, PRIORITY_LABEL[p]]), ["none", "Not read by AI"]].map(([k, label]) => (
            <Link key={k} href={href({ pri: k, page: 1 })} aria-current={pri === k ? "true" : undefined}>{label}</Link>
          ))}
          </span>
        </span>
        <span className="flex items-center gap-1.5">
          <span id="by-sort" className="text-slate-500">Sort</span>
          <span role="group" aria-labelledby="by-sort" className="pgx-seg pgx-seg-sm">
          <Link href={href({ sort: "", page: 1 })} aria-current={!byPriority ? "true" : undefined}>Newest</Link>
          <Link href={href({ sort: "priority", page: 1 })} aria-current={byPriority ? "true" : undefined}>Priority first</Link>
          </span>
        </span>
        <span className="text-xs text-slate-400">AI reads a reply when someone opens the conversation.</span>
      </div>}
      <OwnerFilter owners={owners} path="/inbox" params={keep} className="mb-3" />
      <Card padded={false}>
        {!rows.length ? (
          <EmptyState title={tab === "needs" ? "You're all caught up" : "No conversations here"}
            description={tab === "sent" ? "An email you write with Compose is listed here until the person answers." : "Replies to your campaigns and to the emails you write appear here a few minutes after they arrive. Answer them right here; the reply goes out from the same mailbox, in the same thread."} />
        ) : (
          <ul className="divide-y divide-[var(--pgx-line)]">
            {rows.map((r) => {
              const name = [r.first_name, r.last_name].join(" ").trim();
              const st = r.stage ? stageInfo(r.stage) : null;
              return (
                <li key={r.contact_id}>
                  <Link href={`/inbox/${r.contact_id}`} className="group flex gap-3.5 px-5 py-4 transition-colors hover:bg-brand-50/55">
                    <span className="relative mt-0.5 shrink-0">
                      <span className={cx("grid size-9 place-items-center rounded-full text-xs font-semibold", AVATAR[[...r.email].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR.length])}>
                        {(name || r.email).slice(0, 2).toUpperCase()}
                      </span>
                      {r.unread > 0 && <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-brand-500 ring-2 ring-surface" aria-label="Unread" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className={cx("truncate text-sm", r.unread ? "font-semibold text-slate-900" : "font-medium text-slate-700")}>
                          <PersonCard kind="contact" id={r.contact_id} name={name || r.email} within>{name || r.email} {name && <span className="font-normal text-slate-400">{r.email}</span>}</PersonCard>
                          {r.n > 1 && <span className="ml-1 font-normal text-slate-400">({r.n})</span>}
                        </p>
                        <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums text-slate-500">
                          <span className="hidden items-center gap-1 rounded-lg bg-btn px-2 py-1 font-semibold text-btn-fg group-hover:inline-flex"><Icon name={r.last_in ? "reply" : "eye"} size={12} />{r.last_in ? "Reply" : "Open"}</span>
                          {fmtDate(r.last_at)}
                        </span>
                      </div>
                      <p className={cx("truncate text-sm", r.unread ? "text-slate-800" : "text-slate-600")}>{r.subject || "(no subject)"}</p>
                      <p className="truncate text-sm text-slate-500">{r.written ? htmlToText(r.snippet).replace(/\s+/g, " ").slice(0, 300) : r.snippet}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {r.priority && PRIORITY_LABEL[r.priority] && <Badge tone={PRIORITY_TONE[r.priority]} dot>{PRIORITY_LABEL[r.priority]}</Badge>}
                        {r.intent && INTENT_LABEL[r.intent] && r.intent !== "other" && <Badge tone="violet">{INTENT_LABEL[r.intent]}</Badge>}
                        {st && <span className={cx("pgx-label inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[0.6875rem] font-medium", st.tone)}><span className={cx("size-1.5 rounded-full", st.dot)} />{st.label}</span>}
                        {r.price && <Badge tone="amber" dot>Price: {r.price}</Badge>}
                        {r.campaign && <Badge tone="gray">{r.campaign}</Badge>}
                        {r.written && <Badge tone={r.written === "bounced" ? "red" : "blue"}>{r.written === "bounced" ? "Did not arrive" : "Sent, no answer yet"}</Badge>}
                        {r.last_out && r.last_in && r.last_out > r.last_in && <Badge tone="green">{owners?.other && r.owner_id !== user.id ? "Replied" : "You replied"}</Badge>}
                        {owners?.all && <span className="inline-flex items-center gap-1.5 text-xs text-slate-600"><Initials name={owners.nameOf(r.owner_id)} size={18} />Contact of <UserName id={r.owner_id} name={owners.nameOf(r.owner_id)} within className="font-semibold text-slate-800" /></span>}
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
      <PageHeader title="Inbox" description="Every reply to your campaigns and your own emails, from all connected mailboxes, in one place." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body searchParams={searchParams as Promise<SP>} /></Suspense>
    </>
  );
}
