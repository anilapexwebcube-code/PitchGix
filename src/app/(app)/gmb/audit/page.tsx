import { Suspense } from "react";
import Link from "next/link";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { byOwner, nameOwners, ownersFor } from "@/lib/owners";
import { OwnerCell } from "@/components/owner";
import { LIST_MAX, ListBar, emptyFor, likeOf, readQ } from "@/components/list-bar";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, Table, Td, Th, fmtDate } from "@/components/ui";

export const metadata = { title: "Business Profile audit" };

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_audit");
  const sp = await searchParams, q = readQ(sp.q);
  const owners = await ownersFor(u, sp.by);
  const G = t.gmbClients, A = t.gmbAudits;
  const last = db.select({ score: A.score, at: A.createdAt }).from(A).where(eq(A.clientId, G.id)).orderBy(desc(A.createdAt)).limit(1).as("last");
  const found = await db.select({
    id: G.id, name: G.name, city: G.city, website: G.website, score: last.score, at: last.at, ownerId: G.createdBy,
    n: sql<number>`(select count(*)::int from ${A} a where a.client_id = ${G.id})`,
  }).from(G).leftJoinLateral(last, sql`true`)
    // only the user's own clients
    .where(and(byOwner(u, owners, G.createdBy), q ? or(ilike(G.name, likeOf(q)), ilike(G.city, likeOf(q)), ilike(G.website, likeOf(q))) : undefined))
    // everyone's: the newest clients, because the last audit of every user's client would have to be read first
    .orderBy(owners?.all ? desc(G.updatedAt) : desc(sql`coalesce(${last.at}, ${G.createdAt})`))
    .limit(LIST_MAX + 1);
  const rows = found.slice(0, LIST_MAX);
  await nameOwners(owners, rows.map((r) => r.ownerId));
  if (!rows.length && !owners?.other && !q) {
    return (
      <div className="space-y-4">
      <ListBar owners={owners} path="/gmb/audit" shown={0} />
      <Card>
        <EmptyState title="No clients yet" description="Add a business, read its Google Business Profile, and the audit checks the profile, website, speed and AI access."
          action={<LinkButton href="/gmb/audit/new">Add a client</LinkButton>} />
      </Card>
      </div>
    );
  }
  return (
    <div className="space-y-4">
    <ListBar owners={owners} path="/gmb/audit" q={q} shown={found.length} placeholder="Name, city or website…" />
    <Card padded={false}>
      {!rows.length ? <EmptyState title="No clients here" {...emptyFor(owners, q, "clients")} /> : <Table>
        <thead><tr><Th>Client</Th><Th>City</Th><Th>Website</Th><Th className="text-right">Last score</Th><Th className="text-right">Audits</Th><Th>Last audit</Th>{owners?.all && <Th>Added by</Th>}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-surface-2">
              <Td><Link href={`/gmb/audit/${r.id}`} className="font-medium text-slate-900 hover:text-brand-700">{r.name}</Link></Td>
              <Td>{r.city || "-"}</Td>
              <Td className="max-w-56 truncate">{r.website ? new URL(r.website).hostname : "-"}</Td>
              <Td className="text-right font-mono tabular-nums">{r.score ?? "-"}</Td>
              <Td className="text-right tabular-nums">{r.n ?? 0}</Td>
              <Td>{r.at ? fmtDate(r.at, "Asia/Kolkata") : "-"}</Td>
              <OwnerCell owners={owners} id={r.ownerId} />
            </tr>
          ))}
        </tbody>
      </Table>}
    </Card>
    </div>
  );
}

export default function Page({ searchParams }: PageProps<"/gmb/audit">) {
  return (
    <>
      <PageHeader eyebrow="GMB Tools" title="Business Profile audit"
        description="Find what holds a client's Google Business Profile back, fix it, and show the client the before and after."
        actions={<><LinkButton href="/extension" variant="secondary">Browser extension</LinkButton><LinkButton href="/gmb/audit/new">Add a client</LinkButton></>} />
      <Suspense fallback={<PanelSkeleton rows={6} />}><Body searchParams={searchParams} /></Suspense>
    </>
  );
}
