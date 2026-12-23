import Form from "next/form";
import { Suspense } from "react";
import Link from "next/link";
import { and, desc, ilike, or, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { owned, ownerOf } from "@/lib/scope";
import { byOwner, ownersOf } from "@/lib/owners";
import { OwnerCell, OwnerFilter, OwnerInput } from "@/components/owner";
import { STAGES, stageInfo } from "@/lib/deal-stages";
import { readSort, sortParams, sortRows } from "@/lib/sort";
import { formatMoney, sumByCurrency } from "@/lib/price";
import { Card, EmptyState, Input, LinkButton, PageHeader, PanelSkeleton, SortTh, Stat, Table, Td, Th, cx, fmtDate } from "@/components/ui";
import { Board, type BoardDeal } from "./board";

export const metadata = { title: "Deals" };
type SP = { view?: string; q?: string; sort?: string; dir?: string; by?: string };

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const sp = await searchParams;
  const view = sp.view === "table" ? "table" : "board";
  const q = (sp.q || "").trim();
  const where: SQL | undefined = q
    ? or(ilike(t.deals.website, `%${q}%`), ilike(t.deals.client, `%${q}%`), ilike(t.contacts.email, `%${q}%`))
    : undefined;
  const owners = await ownersOf(user, sp.by, t.deals, t.deals.ownerId);
  const rows = await db.select({
    d: t.deals, email: t.contacts.email, first: t.contacts.firstName, last: t.contacts.lastName,
    days: sql<number>`floor(extract(epoch from now() - ${t.deals.stageChangedAt}) / 86400)::int`,
    paidThisMonth: sql<boolean>`${t.deals.stage} = 'paid' AND ${t.deals.stageChangedAt} >= date_trunc('month', now())`,
  }).from(t.deals).leftJoin(t.contacts, and(sql`${t.contacts.id} = ${t.deals.contactId}`, owned(user, ownerOf.contacts)))
    // a member sees only their own deals; an admin sees everyone's
    .where(and(where, byOwner(user, owners, t.deals.ownerId))).orderBy(desc(t.deals.updatedAt)).limit(1000);

  const deals: BoardDeal[] = rows.map((r) => ({
    id: r.d.id, website: r.d.website, stage: r.d.stage, currency: r.d.currency, quotedPrice: r.d.quotedPrice, finalPrice: r.d.finalPrice,
    client: r.d.client, contact: r.email ? ([r.first, r.last].join(" ").trim() || r.email) : null, days: r.days,
    by: owners ? owners.nameOf(r.d.ownerId) : null,
  }));
  const open = deals.filter((d) => !["paid", "lost"].includes(d.stage));
  const owed = deals.filter((d) => d.stage === "agreed" || d.stage === "published");
  const paidMonth = rows.filter((r) => r.paidThisMonth).map((r) => r.d);
  const decided = deals.filter((d) => ["agreed", "published", "paid", "lost"].includes(d.stage));
  const won = decided.filter((d) => d.stage !== "lost").length;
  type Row = (typeof rows)[number];
  const num = (v: string | number | null) => (v === null || v === "" ? null : Number(v));
  const GET = {
    website: (r: Row) => r.d.website, stage: (r: Row) => STAGES.findIndex((x) => x.key === r.d.stage), contact: (r: Row) => r.email,
    client: (r: Row) => r.d.client, quoted: (r: Row) => num(r.d.quotedPrice), final: (r: Row) => num(r.d.finalPrice), updated: (r: Row) => r.d.updatedAt,
  };
  const s = readSort("/deals", sp, Object.keys(GET), "updated");
  const sorted = sortRows(rows, GET[s.key as keyof typeof GET], s.dir);

  return (
    <>
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Open deals" value={open.length} sub={`${deals.filter((d) => d.stage === "negotiating").length} negotiating`} />
        <Stat label="Pipeline value" value={sumByCurrency(open) || "-"} sub="final price, else quoted" />
        <Stat label="Agreed / published" value={sumByCurrency(owed) || "-"} sub={`${owed.length} deal${owed.length === 1 ? "" : "s"} not paid yet`} />
        <Stat label="Paid this month" value={sumByCurrency(paidMonth) || "-"} tone="good" sub={decided.length ? `win rate ${Math.round((won / decided.length) * 100)}%` : "no closed deals yet"} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg bg-slate-100 p-0.5 text-sm">
          {(["board", "table"] as const).map((v) => (
            <Link key={v} href={`/deals?view=${v}${q ? `&q=${encodeURIComponent(q)}` : ""}${owners?.param ? `&by=${owners.param}` : ""}`}
              className={cx("rounded-md px-3 py-1 font-medium capitalize", view === v ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}>{v}</Link>
          ))}
        </div>
        <Form action="/deals" className="flex gap-2">
          <input type="hidden" name="view" value={view} />
          <OwnerInput owners={owners} />
          <Input name="q" defaultValue={q} placeholder="Search website, client, email" className="w-64" />
        </Form>
        <OwnerFilter owners={owners} path="/deals" params={{ view, q, ...sortParams(s) }} />
      </div>
      {!deals.length ? (
        <Card><EmptyState title={q ? "No deals match" : "No deals yet"}
          description="A deal opens automatically when someone replies to a campaign, and a price in the reply is picked up as the quoted price. You can also add one by hand."
          action={<LinkButton href="/deals/new">New deal</LinkButton>} /></Card>
      ) : view === "board" ? <Board deals={deals} /> : (
        <Card padded={false}>
          <Table id="deals">
            <thead><tr><SortTh k="website" s={s}>Website</SortTh><SortTh k="stage" s={s}>Stage</SortTh><SortTh k="contact" s={s}>Contact</SortTh><SortTh k="client" s={s}>Client</SortTh><SortTh k="quoted" s={s} first="desc" className="text-right">Quoted</SortTh><SortTh k="final" s={s} first="desc" className="text-right">Final</SortTh><SortTh k="updated" s={s} first="desc">Updated</SortTh>{owners && <Th>Added by</Th>}</tr></thead>
            <tbody>
              {sorted.map(({ d, email }) => {
                const s = stageInfo(d.stage);
                return (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <Td><Link href={`/deals/${d.id}`} className="font-medium text-slate-900 hover:text-brand-700">{d.website}</Link></Td>
                    <Td><span className={cx("rounded-full px-2 py-0.5 text-xs font-medium", s.tone)}>{s.label}</span></Td>
                    <Td className="text-slate-600">{email ?? "-"}</Td>
                    <Td className="text-slate-600">{d.client || "-"}</Td>
                    <Td className="text-right tabular-nums">{formatMoney(d.quotedPrice, d.currency)}</Td>
                    <Td className="text-right tabular-nums font-medium">{formatMoney(d.finalPrice, d.currency)}</Td>
                    <Td className="text-slate-500">{fmtDate(d.updatedAt)}</Td>
                    <OwnerCell owners={owners} id={d.ownerId} />
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </Card>
      )}
    </>
  );
}

export default function DealsPage({ searchParams }: PageProps<"/deals">) {
  return (
    <>
      <PageHeader title="Deals" description="Guest post and PR deals from first reply to payment. Drag a card to change its stage."
        actions={<LinkButton href="/deals/new">New deal</LinkButton>} />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body searchParams={searchParams as Promise<SP>} /></Suspense>
    </>
  );
}
