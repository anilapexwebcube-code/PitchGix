import { Suspense } from "react";
import Link from "next/link";
import { desc, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { byOwner, ownersOf } from "@/lib/owners";
import { OwnerCell, OwnerFilter } from "@/components/owner";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, Table, Td, Th, fmtDate } from "@/components/ui";

export const metadata = { title: "Business Profile audit" };

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_audit");
  const owners = await ownersOf(u, (await searchParams).by, t.gmbClients, t.gmbClients.createdBy);
  const last = db.select({
    clientId: t.gmbAudits.clientId,
    score: t.gmbAudits.score,
    at: t.gmbAudits.createdAt,
    n: sql<number>`count(*) over (partition by ${t.gmbAudits.clientId})`.as("n"),
    rn: sql<number>`row_number() over (partition by ${t.gmbAudits.clientId} order by ${t.gmbAudits.createdAt} desc)`.as("rn"),
  }).from(t.gmbAudits).as("last");
  const rows = await db.select({
    id: t.gmbClients.id, name: t.gmbClients.name, city: t.gmbClients.city, website: t.gmbClients.website,
    score: last.score, at: last.at, n: last.n, ownerId: t.gmbClients.createdBy,
  }).from(t.gmbClients)
    .leftJoin(last, sql`${last.clientId} = ${t.gmbClients.id} and ${last.rn} = 1`)
    // only the user's own clients (an admin sees every one)
    .where(byOwner(u, owners, t.gmbClients.createdBy))
    .orderBy(desc(sql`coalesce(${last.at}, ${t.gmbClients.createdAt})`))
    .limit(500);
  if (!rows.length && !owners?.by) {
    return (
      <Card>
        <EmptyState title="No clients yet" description="Add a business, read its Google Business Profile, and the audit checks the profile, website, speed and AI access."
          action={<LinkButton href="/gmb/audit/new">Add a client</LinkButton>} />
      </Card>
    );
  }
  return (
    <div className="space-y-4">
    <OwnerFilter owners={owners} path="/gmb/audit" />
    <Card padded={false}>
      {!rows.length ? <EmptyState title="No clients here" description="This user has not added a client yet." /> : <Table>
        <thead><tr><Th>Client</Th><Th>City</Th><Th>Website</Th><Th className="text-right">Last score</Th><Th className="text-right">Audits</Th><Th>Last audit</Th>{owners && <Th>Added by</Th>}</tr></thead>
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
