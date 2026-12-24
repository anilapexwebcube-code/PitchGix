import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { owned } from "@/lib/scope";
import { OwnerNote } from "@/components/owner";
import { InlineAction } from "@/components/forms";
import { Badge, Card, CollapsibleCard, EmptyState, LinkButton, Notice, PageHeader, PanelSkeleton, Table, Td, Th, fmtDate } from "@/components/ui";
import { ClientForm } from "../forms";
import { deleteClient } from "../actions";

export const metadata = { title: "Client" };

async function Body({ params, searchParams }: { params: Promise<{ clientId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_audit");
  const { clientId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) notFound();
  // only the user's own client (an admin: any)
  const [client] = await db.select().from(t.gmbClients).where(and(eq(t.gmbClients.id, clientId), owned(u, t.gmbClients.createdBy))).limit(1);
  if (!client) notFound();
  const audits = await db.select({
    id: t.gmbAudits.id, kind: t.gmbAudits.kind, status: t.gmbAudits.status, score: t.gmbAudits.score,
    createdAt: t.gmbAudits.createdAt, shared: t.gmbAudits.shareToken, creator: t.users.name,
  }).from(t.gmbAudits).leftJoin(t.users, eq(t.users.id, t.gmbAudits.createdBy))
    .where(eq(t.gmbAudits.clientId, clientId)).orderBy(desc(t.gmbAudits.createdAt)).limit(200);
  const hasDone = audits.some((a) => a.status === "done");
  return (
    <>
      <PageHeader title={client.name} by={<OwnerNote viewer={u} by={[["Added by", client.createdBy]]} />} back={{ href: "/gmb/audit", label: "Business Profile audit" }}
        description={[client.city, client.website && new URL(client.website).hostname, client.keywords.length ? `Search terms: ${client.keywords.join(", ")}` : ""].filter(Boolean).join(" · ")}
        actions={<LinkButton href={`/gmb/audit/${client.id}/start`}>{hasDone ? "Run a follow-up audit" : "Run the first audit"}</LinkButton>} />
      <div className="space-y-5">
        {(await searchParams).already === "1" && <Notice tone="blue">This business is already in your list, so nothing new was added. Here it is, with its audits.</Notice>}
        <Card title="Audits" padded={false}>
          {audits.length === 0 ? (
            <EmptyState title="No audits yet" description="Open the client's Business Profile, then run the first audit."
              action={<LinkButton href={`/gmb/audit/${client.id}/start`}>Run the first audit</LinkButton>} />
          ) : (
            <Table>
              <thead><tr><Th>Date</Th><Th>Type</Th><Th className="text-right">Score</Th><Th>Client link</Th><Th>By</Th><Th /></tr></thead>
              <tbody>
                {audits.map((a) => (
                  <tr key={a.id} className="hover:bg-surface-2">
                    <Td>{fmtDate(a.createdAt, "Asia/Kolkata")}</Td>
                    <Td>{a.kind === "first" ? "First audit" : "Follow-up"}{a.status === "running" && <span className="ml-2"><Badge tone="amber" dot>Running</Badge></span>}</Td>
                    <Td className="text-right font-mono tabular-nums">{a.score ?? "-"}</Td>
                    <Td>{a.shared ? <Badge tone="green" dot>Shared</Badge> : <span className="text-slate-400">Off</span>}</Td>
                    <Td>{a.creator ?? "-"}</Td>
                    <Td className="text-right"><Link href={`/gmb/audit/report/${a.id}`} className="font-medium text-brand-700 hover:underline">Open report</Link></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        <CollapsibleCard title="Client details" description="Name, website, Google listing, search terms and notes." defaultOpen={audits.length === 0}>
          <ClientForm client={client} />
        </CollapsibleCard>
        <div className="flex justify-end">
          <InlineAction action={deleteClient} fields={{ id: client.id }} label="Delete client" variant="danger"
            confirm={{ title: `Delete ${client.name}?`, message: "Every audit of this client, deep audits included, is deleted with its issues and client links. So are its saved reviews, reply drafts, posts, photos, customers, review requests and private notes. This cannot be undone. Its map scans and schedules are kept, and nothing changes on Google.", confirmLabel: "Delete client", tone: "danger" }} />
        </div>
      </div>
    </>
  );
}

export default function Page({ params, searchParams }: PageProps<"/gmb/audit/[clientId]">) {
  return <Suspense fallback={<PanelSkeleton rows={8} />}><Body params={params} searchParams={searchParams} /></Suspense>;
}
