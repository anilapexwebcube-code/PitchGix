import Form from "next/form";
import { Suspense } from "react";
import Link from "next/link";
import { and, desc, ilike, or, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { owned, ownerOf } from "@/lib/scope";
import { byOwner, nameOwners, ownersFor, viewAs } from "@/lib/owners";
import { OwnerCell, OwnerFilter, OwnerInput } from "@/components/owner";
import { STAGES, stageInfo } from "@/lib/deal-stages";
import { readSort, sortParams, sortRows } from "@/lib/sort";
import { formatMoney, sumByCurrency } from "@/lib/price";
import { Card, EmptyState, Input, LinkButton, PageHeader, PanelSkeleton, SortTh, Stat, Table, Td, Th, cx, fmtDate } from "@/components/ui";
import { Board, type BoardDeal } from "./board";
import { PersonCard } from "@/components/person-card";

export const metadata = { title: "Deals" };
const MAX = 1000;
type SP = { view?: string; q?: string; sort?: string; dir?: string; by?: string };

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const sp = await searchParams;
  const view = sp.view === "table" ? "table" : "board";
  const q = (sp.q || "").trim();
  const where: SQL | undefined = q
    ? or(ilike(t.deals.website, `%${q}%`), ilike(t.deals.client, `%${q}%`), ilike(t.contacts.email, `%${q}%`))
    : undefined;
  const owners = await ownersFor(user, sp.by);
  const contact = and(sql`${t.contacts.id} = ${t.deals.contactId}`, owned(viewAs(user, owners), ownerOf.contacts));
  const paidMonth = sql<boolean>`${t.deals.stage} = 'paid' AND ${t.deals.stageChangedAt} >= date_trunc('month', now())`;
  // the figures count every deal the filters find; the board and the table show the newest
  const [sums, rows] = await Promise.all([db.select({
    stage: t.deals.stage, currency: t.deals.currency, paidMonth: sql<boolean>`${paidMonth}`.as("paid_month"), n: sql<number>`count(*)::int`,
    finalPrice: sql<string>`sum(coalesce(${t.deals.finalPrice}, ${t.deals.quotedPrice}, 0))`, quotedPrice: sql<string | null>`null`,
  }).from(t.deals).leftJoin(t.contacts, contact).where(and(where, byOwner(user, owners, t.deals.ownerId))).groupBy(t.deals.stage, t.deals.currency, sql`paid_month`),
  db.select({
    d: t.deals, email: t.contacts.email, first: t.contacts.firstName, last: t.contacts.lastName,
    days: sql<number>`floor(extract(epoch from now() - ${t.deals.stageChangedAt}) / 86400)::int`,
  }).from(t.deals).leftJoin(t.contacts, contact)
    .where(and(where, byOwner(user, owners, t.deals.ownerId))).orderBy(desc(t.deals.updatedAt)).limit(MAX)]);
  await nameOwners(owners, rows.map((r) => r.d.ownerId));

  const deals: BoardDeal[] = rows.map((r) => ({
    id: r.d.id, website: r.d.website, stage: r.d.stage, currency: r.d.currency, quotedPrice: r.d.quotedPrice, finalPrice: r.d.finalPrice,
    client: r.d.client, contact: r.email ? ([r.first, r.last].join(" ").trim() || r.email) : null, days: r.days,
    by: owners?.all ? owners.nameOf(r.d.ownerId) : null,
  }));
  type Sum = (typeof sums)[number];
  const count = (list: Sum[]) => list.reduce((a, x) => a + x.n, 0);
  const open = sums.filter((d) => !["paid", "lost"].includes(d.stage));
  const owed = sums.filter((d) => d.stage === "agreed" || d.stage === "published"), owedN = count(owed);
  const decided = count(sums.filter((d) => ["agreed", "published", "paid", "lost"].includes(d.stage)));
  const won = decided - count(sums.filter((d) => d.stage === "lost")), everything = count(sums);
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
        <Stat label="Open deals" value={count(open)} sub={`${count(sums.filter((d) => d.stage === "negotiating"))} negotiating`} />
        <Stat label="Pipeline value" value={sumByCurrency(open) || "-"} sub="final price, else quoted" />
        <Stat label="Agreed / published" value={sumByCurrency(owed) || "-"} sub={`${owedN} deal${owedN === 1 ? "" : "s"} not paid yet`} />
        <Stat label="Paid this month" value={sumByCurrency(sums.filter((d) => d.paidMonth)) || "-"} tone="good" sub={decided ? `win rate ${Math.round((won / decided) * 100)}%` : "no closed deals yet"} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Show as" className="pgx-seg">
          {(["board", "table"] as const).map((v) => (
            <Link key={v} href={`/deals?view=${v}${q ? `&q=${encodeURIComponent(q)}` : ""}${owners?.param ? `&by=${owners.param}` : ""}`}
              aria-current={view === v ? "true" : undefined} className="capitalize">{v}</Link>
          ))}
        </div>
        <Form action="/deals" className="flex gap-2">
          <input type="hidden" name="view" value={view} />
          <OwnerInput owners={owners} />
          <Input name="q" defaultValue={q} placeholder="Search website, client, email" className="w-64" />
        </Form>
        <OwnerFilter owners={owners} path="/deals" params={{ view, q, ...sortParams(s) }} />
      </div>
      {everything > MAX && <p className="mb-4 text-xs text-slate-500">The newest {MAX.toLocaleString("en-US")} of {everything.toLocaleString("en-US")} deals are shown. Use the search to find an older one.</p>}
      {!deals.length ? (
        <Card><EmptyState title={q ? "No deals match" : "No deals yet"}
          description="A deal opens automatically when someone replies to a campaign, and a price in the reply is picked up as the quoted price. You can also add one by hand."
          action={<LinkButton href="/deals/new">New deal</LinkButton>} /></Card>
      ) : view === "board" ? <Board deals={deals} /> : (
        <Card padded={false}>
          <Table id="deals">
            <thead><tr><SortTh k="website" s={s}>Website</SortTh><SortTh k="stage" s={s}>Stage</SortTh><SortTh k="contact" s={s}>Contact</SortTh><SortTh k="client" s={s}>Client</SortTh><SortTh k="quoted" s={s} first="desc" className="text-right">Quoted</SortTh><SortTh k="final" s={s} first="desc" className="text-right">Final</SortTh><SortTh k="updated" s={s} first="desc">Updated</SortTh>{owners?.all && <Th>Added by</Th>}</tr></thead>
            <tbody>
              {sorted.map(({ d, email }) => {
                const s = stageInfo(d.stage);
                return (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <Td><Link href={`/deals/${d.id}`} className="font-medium text-slate-900 hover:text-brand-700">{d.website}</Link></Td>
                    <Td><span className={cx("pgx-label rounded-full px-2 py-0.5 text-xs font-medium", s.tone)}>{s.label}</span></Td>
                    <Td className="text-slate-600">{email && d.contactId ? <PersonCard kind="contact" id={d.contactId} name={email} href={`/contacts/${d.contactId}`} className="hover:text-brand-700" /> : "-"}</Td>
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
