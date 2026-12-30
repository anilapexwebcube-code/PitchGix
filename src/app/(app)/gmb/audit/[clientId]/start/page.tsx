import { Suspense } from "react";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { owned } from "@/lib/scope";
import { auditsLeft } from "@/lib/gmb/audit-credits";
import { Notice, PageHeader, PanelSkeleton } from "@/components/ui";
import { ProfileForm } from "../../forms";

export const metadata = { title: "Run an audit" };

async function Body({ params }: { params: Promise<{ clientId: string }> }) {
  const u = await requireTool("gmb_audit");
  const { clientId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) notFound();
  // only the user's own client (an admin: any)
  const [client] = await db.select().from(t.gmbClients).where(and(eq(t.gmbClients.id, clientId), owned(u, t.gmbClients.createdBy))).limit(1);
  if (!client) notFound();
  const [last] = await db.select({ profile: t.gmbAudits.profile }).from(t.gmbAudits)
    .where(eq(t.gmbAudits.clientId, clientId)).orderBy(desc(t.gmbAudits.createdAt)).limit(1);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return (
    <>
      <PageHeader title={`Audit: ${client.name}`} back={{ href: `/gmb/audit/${client.id}`, label: client.name }}
        description="Open the client's Business Profile and copy what you see. Anything you leave empty is marked as not measured, never guessed." />
      <div className="space-y-5">
        {last && <Notice>The form starts with the values of the last audit. Update every field from the profile as it is today.</Notice>}
        {client.mapsUrl && <Notice tone="green">Maps listing: <a href={client.mapsUrl} target="_blank" rel="noopener noreferrer" className="font-medium underline">open in a new tab</a></Notice>}
        <ProfileForm clientId={client.id} prefill={last?.profile ?? null} today={today} left={await auditsLeft(u.id)}
          client={{ name: client.name, phone: client.phone, address: client.address, website: client.website }}
          googleFill={client.placeId || client.address ? { placeId: client.placeId, name: client.name, address: client.address } : undefined}
          mapsUrl={client.mapsUrl} />
      </div>
    </>
  );
}

export default function Page({ params }: PageProps<"/gmb/audit/[clientId]/start">) {
  return <Suspense fallback={<PanelSkeleton rows={12} />}><Body params={params} /></Suspense>;
}
