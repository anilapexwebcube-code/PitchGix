import { Suspense } from "react";
import Link from "next/link";
import { desc } from "drizzle-orm";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { htmlToText } from "@/lib/template";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, Table, Td, Th, fmtDate } from "@/components/ui";

export const metadata = { title: "Templates" };

async function Body() {
  await requireUser();
  const rows = await db.select().from(t.templates).orderBy(desc(t.templates.updatedAt));
  if (!rows.length) {
    return <EmptyState title="No templates yet" description="Save your best pitches once and reuse them in any campaign step."
      action={<LinkButton href="/templates/new">New template</LinkButton>} />;
  }
  return (
    <Table>
      <thead><tr><Th>Template</Th><Th>Subject</Th><Th>Updated</Th></tr></thead>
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

export default function TemplatesPage() {
  return (
    <>
      <PageHeader title="Templates" description="Reusable emails with variables like {{first_name|there}} and spintax like {Hi|Hello}."
        actions={<LinkButton href="/templates/new">New template</LinkButton>} />
      <Card padded={false}><Suspense fallback={<PanelSkeleton />}><Body /></Suspense></Card>
    </>
  );
}
