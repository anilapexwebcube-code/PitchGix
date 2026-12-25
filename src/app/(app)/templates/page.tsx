import { Suspense } from "react";
import Link from "next/link";
import { and, desc, ilike } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { byOwner, nameOwners, ownersFor } from "@/lib/owners";
import { OwnerCell } from "@/components/owner";
import { LIST_MAX, ListBar, emptyFor, likeOf, readQ } from "@/components/list-bar";
import { readSort, sortParams, sortRows } from "@/lib/sort";
import { htmlToText } from "@/lib/template";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, SortTh, Table, Td, Th, fmtDate } from "@/components/ui";

export const metadata = { title: "Templates" };
type SP = { sort?: string; dir?: string; by?: string; q?: string };

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const sp = await searchParams;
  const owners = await ownersFor(user, sp.by), q = readQ(sp.q);
  const found = await db.select().from(t.templates).where(and(byOwner(user, owners, t.templates.createdBy), q ? ilike(t.templates.name, likeOf(q)) : undefined)).orderBy(desc(t.templates.updatedAt)).limit(LIST_MAX + 1);
  const all = found.slice(0, LIST_MAX);
  await nameOwners(owners, all.map((r) => r.createdBy));
  type Row = (typeof all)[number];
  const GET = { name: (r: Row) => r.name, subject: (r: Row) => r.subject, updated: (r: Row) => r.updatedAt };
  const s = readSort("/templates", sp, Object.keys(GET), "updated");
  const rows = sortRows(all, GET[s.key as keyof typeof GET], s.dir);
  const bar = <ListBar owners={owners} path="/templates" params={sortParams(s)} q={q} shown={found.length} className="border-b border-line px-5 py-3" />;
  if (!rows.length) {
    return <>{bar}<EmptyState title="No templates yet" description="Save your best pitches once and reuse them in any campaign step."
      action={<LinkButton href="/templates/new">New template</LinkButton>} {...emptyFor(owners, q, "templates")} /></>;
  }
  return (
    <>
    {bar}
    <Table id="templates">
      <thead><tr><SortTh k="name" s={s}>Template</SortTh><SortTh k="subject" s={s}>Subject</SortTh><SortTh k="updated" s={s} first="desc">Updated</SortTh>{owners?.all && <Th>Added by</Th>}</tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <Td>
              <Link href={`/templates/${r.id}`} className="font-medium text-slate-900 hover:text-brand-700">{r.name}</Link>
              <p className="max-w-md truncate text-xs text-slate-500">{htmlToText(r.bodyHtml).slice(0, 140)}</p>
            </Td>
            <Td className="max-w-xs truncate">{r.subject || <span className="text-slate-400">-</span>}</Td>
            <Td className="text-xs text-slate-500">{fmtDate(r.updatedAt)}</Td>
            <OwnerCell owners={owners} id={r.createdBy} />
          </tr>
        ))}
      </tbody>
    </Table>
    </>
  );
}

export default function TemplatesPage({ searchParams }: PageProps<"/templates">) {
  return (
    <>
      <PageHeader title="Templates" description="Reusable emails with variables like {{first_name|there}} and spintax like {Hi|Hello}."
        actions={<LinkButton href="/templates/new">New template</LinkButton>} />
      <Card padded={false}><Suspense fallback={<PanelSkeleton />}><Body searchParams={searchParams as Promise<SP>} /></Suspense></Card>
    </>
  );
}
