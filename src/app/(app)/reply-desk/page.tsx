import Form from "next/form";
import { Suspense } from "react";
import Link from "next/link";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { RATED_AFTER, listedFor, replyOutcomes, usesOf } from "@/lib/reply-desk";
import { readSort, sortParams, sortRows } from "@/lib/sort";
import { nameOwners, ownersFor, viewAs } from "@/lib/owners";
import { LIST_MAX } from "@/components/list-bar";
import { OwnerCell, OwnerFilter, OwnerInput } from "@/components/owner";
import { Badge, Card, EmptyState, Input, LinkButton, PageHeader, PanelSkeleton, Select, SortTh, Table, Td, Th, buttonClass, fmtDate } from "@/components/ui";
import { DeskTabs } from "./tabs";

export const metadata = { title: "Get Replies" };
type SP = { q?: string; cat?: string; sort?: string; dir?: string; by?: string };

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const sp = await searchParams;
  const q = (sp.q || "").trim().slice(0, 100);
  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  // a user's Reply Desk: their own replies and the ones shared with the team
  const owners = await ownersFor(user, sp.by), v = viewAs(user, owners);
  const [found, cats] = await Promise.all([
    db.select({ r: t.savedReplies, by: t.users.name }).from(t.savedReplies)
      .leftJoin(t.users, eq(t.users.id, t.savedReplies.createdBy))
      .where(and(
        listedFor(v),
        sp.cat ? eq(t.savedReplies.category, sp.cat) : undefined,
        q ? or(ilike(t.savedReplies.title, like), ilike(t.savedReplies.body, like), ilike(t.savedReplies.category, like), ilike(t.savedReplies.shortcut, like)) : undefined,
      ))
      .orderBy(desc(t.savedReplies.updatedAt)).limit(LIST_MAX + 1),
    db.selectDistinct({ c: t.savedReplies.category }).from(t.savedReplies).where(listedFor(v)).orderBy(t.savedReplies.category).limit(500),
  ]);
  const all = found.slice(0, LIST_MAX);
  await nameOwners(owners, all.map((x) => x.r.createdBy));
  const outcomes = await replyOutcomes(all.map((x) => x.r.id), usesOf(v));
  type Row = (typeof all)[number];
  const rate = (x: Row) => { const o = outcomes.get(x.r.id); return o && o.tracked >= RATED_AFTER ? o.replied / o.tracked : null; };
  const GET = {
    title: (x: Row) => x.r.title, category: (x: Row) => x.r.category, uses: (x: Row) => x.r.useCount,
    rate, won: (x: Row) => outcomes.get(x.r.id)?.won ?? 0,
    last: (x: Row) => x.r.lastUsedAt, updated: (x: Row) => x.r.updatedAt,
  };
  const s = readSort("/reply-desk", sp, Object.keys(GET), "uses");
  const rows = sortRows(all, GET[s.key as keyof typeof GET], s.dir);
  const filtered = !!(q || sp.cat);

  return (
    <>
      <DeskTabs viewer={user} active="replies" />
      <Form className="mb-4 flex flex-wrap items-end gap-2" action="/reply-desk">
        <OwnerInput owners={owners} />
        <Input name="q" defaultValue={q} placeholder="Search title, text, shortcut…" className="w-72" />
        <Select name="cat" defaultValue={sp.cat || ""} className="w-48">
          <option value="">All categories</option>
          {cats.filter((c) => c.c).map((c) => <option key={c.c} value={c.c}>{c.c}</option>)}
        </Select>
        <button className={buttonClass("secondary")}>Filter</button>
        {filtered && <Link href={`/reply-desk${owners?.param ? `?by=${owners.param}` : ""}`} className="px-2 text-sm text-slate-500 hover:text-slate-800">Clear</Link>}
      </Form>
      <OwnerFilter owners={owners} path="/reply-desk" params={{ q, cat: sp.cat, ...sortParams(s) }} className="mb-4" />
      {found.length > LIST_MAX && <p className="mb-4 text-xs text-slate-500">The newest {LIST_MAX} are shown. Use the search to find an older one.</p>}
      <Card padded={false}>
        {!rows.length ? (
          filtered
            ? <EmptyState title="Nothing matches" description="Try other words, or clear the filter." />
            : <EmptyState title="No saved replies yet"
                description={<>Save the answers your team types again and again (prices, payment, turnaround…). In any inbox conversation, type <b>/</b> in the reply box to drop one in with the contact&apos;s details filled.</>}
                action={<LinkButton href="/reply-desk/new">New saved reply</LinkButton>} />
        ) : (
          <Table id="saved-replies">
            <thead><tr>
              <SortTh k="title" s={s}>Reply</SortTh><SortTh k="category" s={s}>Category</SortTh>
              <SortTh k="uses" s={s} first="desc" className="text-right">Used</SortTh>
              <SortTh k="rate" s={s} first="desc" className="text-right">Got a reply</SortTh>
              <SortTh k="won" s={s} first="desc" className="text-right">Deals agreed</SortTh>
              <SortTh k="last" s={s} first="desc">Last used</SortTh>
              <SortTh k="updated" s={s} first="desc">Updated</SortTh>
              {owners?.all && <Th>Added by</Th>}
            </tr></thead>
            <tbody>
              {rows.map(({ r, by }) => (
                <tr key={r.id}>
                  <Td>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/reply-desk/${r.id}`} className="font-medium text-slate-900 hover:text-brand-700">{r.title}</Link>
                      {r.shortcut && <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[0.6875rem] text-slate-600">/{r.shortcut}</code>}
                      {r.visibility === "personal" && <Badge tone="gray">{r.createdBy === user.id ? "Only me" : "Personal"}</Badge>}
                    </div>
                    <p className="max-w-xl truncate text-xs text-slate-500">{r.body.slice(0, 160)}</p>
                    {!owners?.all && by && r.createdBy !== v.id && <p className="text-[0.6875rem] text-slate-400">by {by}</p>}
                  </Td>
                  <Td>{r.category ? <Badge tone="blue">{r.category}</Badge> : <span className="text-slate-400">-</span>}</Td>
                  <Td className="text-right tabular-nums">{r.useCount}</Td>
                  <Td className="text-right tabular-nums">{(() => {
                    const o = outcomes.get(r.id);
                    if (!o || o.tracked < RATED_AFTER) return <span className="text-xs text-slate-400" title={`Shown after ${RATED_AFTER} inbox uses`}>{o ? `${o.tracked} of ${RATED_AFTER} uses` : "-"}</span>;
                    const pct = Math.round((o.replied / o.tracked) * 100);
                    return <span title={`${o.replied} of ${o.tracked} inbox uses got an answer within 14 days`}
                      className={pct >= 50 ? "font-medium text-emerald-700" : pct >= 25 ? "text-amber-700" : "text-slate-600"}>{pct}%</span>;
                  })()}</Td>
                  <Td className="text-right tabular-nums">{outcomes.get(r.id)?.won || <span className="text-slate-400">0</span>}</Td>
                  <Td className="text-xs text-slate-500">{r.lastUsedAt ? fmtDate(r.lastUsedAt) : "Never"}</Td>
                  <Td className="text-xs text-slate-500">{fmtDate(r.updatedAt)}</Td>
                  <OwnerCell owners={owners} id={r.createdBy} />
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {rows.length > 0 && (
        <p className="mt-3 text-xs text-slate-500">
          <b>Got a reply</b>: of {user.role === "admin" ? "the" : "your"} inbox replies that used this saved reply, the share where the contact answered within 14 days (shown after {RATED_AFTER} uses).{" "}
          <b>Deals agreed</b>: of those contacts, how many deals reached Agreed, Published or Paid afterwards. The AI uses these results when it suggests replies.
        </p>
      )}
    </>
  );
}

export default function ReplyDeskPage({ searchParams }: PageProps<"/reply-desk">) {
  return (
    <>
      <PageHeader title="Get Replies" description="Ready answers for client questions. Type / in any inbox reply to use one."
        actions={<LinkButton href="/reply-desk/new">New saved reply</LinkButton>} />
      <Suspense fallback={<PanelSkeleton />}><Body searchParams={searchParams as Promise<SP>} /></Suspense>
    </>
  );
}
