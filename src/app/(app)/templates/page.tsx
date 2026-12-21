import { Suspense } from "react";
import Link from "next/link";
import { desc } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { owned } from "@/lib/scope";
import { readSort, sortRows } from "@/lib/sort";
import { htmlToText } from "@/lib/template";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, SortTh, Table, Td, fmtDate } from "@/components/ui";

export const metadata = { title: "Templates" };
type SP = { sort?: string; dir?: string };

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const all = await db.select().from(t.templates).where(owned(user, t.templates.createdBy)).orderBy(desc(t.templates.updatedAt));
  type Row = (typeof all)[number];
  const GET = { name: (r: Row) => r.name, subject: (r: Row) => r.subject, updated: (r: Row) => r.updatedAt };
  const s = readSort("/templates", await searchParams, Object.keys(GET), "updated");
  const rows = sortRows(all, GET[s.key as keyof typeof GET], s.dir);
  if (!rows.length) {
    return <EmptyState title="No templates yet" description="Save your best pitches once and reuse them in any campaign step."
      action={<LinkButton href="/templates/new">New template</LinkButton>} />;
  }
  return (
    <Table id="templates">
      <thead><tr><SortTh k="name" s={s}>Template</SortTh><SortTh k="subject" s={s}>Subject</SortTh><SortTh k="updated" s={s} first="desc">Updated</SortTh></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <Td>
              <Link href={`/templates/${r.id}`} className="font-medium text-slate-900 hover:text-brand-700">{r.name}</Link>
              <p className="max-w-md truncate text-xs text-slate-500">{htmlToText(r.bodyHtml).slice(0, 140)}</p>
            </Td>
            <Td className="max-w-xs truncate">{r.subject || <span className="text-slate-400">-</span>}</Td>
            <Td className="text-xs text-slate-500">{fmtDate(r.updatedAt)}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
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
