import { Suspense } from "react";
import Link from "next/link";
import { desc } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { byOwner, ownersOf } from "@/lib/owners";
import { OwnerCell, OwnerFilter } from "@/components/owner";
import { readSort, sortParams, sortRows } from "@/lib/sort";
import { htmlToText } from "@/lib/template";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, SortTh, Table, Td, Th, fmtDate } from "@/components/ui";

export const metadata = { title: "Templates" };
type SP = { sort?: string; dir?: string; by?: string };

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const sp = await searchParams;
  const owners = await ownersOf(user, sp.by, t.templates, t.templates.createdBy);
  const all = await db.select().from(t.templates).where(byOwner(user, owners, t.templates.createdBy)).orderBy(desc(t.templates.updatedAt));
  type Row = (typeof all)[number];
  const GET = { name: (r: Row) => r.name, subject: (r: Row) => r.subject, updated: (r: Row) => r.updatedAt };
  const s = readSort("/templates", sp, Object.keys(GET), "updated");
  const rows = sortRows(all, GET[s.key as keyof typeof GET], s.dir);
  if (!rows.length) {
    return <EmptyState title="No templates yet" description="Save your best pitches once and reuse them in any campaign step."
      action={<LinkButton href="/templates/new">New template</LinkButton>} />;
  }
  return (
    <>
    <OwnerFilter owners={owners} path="/templates" params={sortParams(s)} className="border-b border-line px-5 py-3" />
    <Table id="templates">
      <thead><tr><SortTh k="name" s={s}>Template</SortTh><SortTh k="subject" s={s}>Subject</SortTh><SortTh k="updated" s={s} first="desc">Updated</SortTh>{owners && <Th>Added by</Th>}</tr></thead>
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
