import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { isAdmin, isUuid, myCampaignIds, myMailboxIds, owned, ownerOf } from "@/lib/scope";
import { personText } from "@/lib/recipients";
import { isSuppressed } from "@/lib/suppression";
import { Badge, Card, Notice, PageHeader, PanelSkeleton, StatusBadge, fmtDate } from "@/components/ui";
import { WriteTo } from "@/components/compose";
import { ContactForm } from "../contact-form";
import { OwnerNote } from "@/components/owner";

export const metadata = { title: "Contact" };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireTool("outreach");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // only the viewer's own contact (an admin: anyone's)
  const c = await db.query.contacts.findFirst({ where: and(eq(t.contacts.id, id), owned(user, ownerOf.contacts)) });
  if (!c) notFound();
  // and of its history only what came from the viewer's own lists, campaigns and mailboxes
  const admin = isAdmin(user);
  const notOthers = (campaign: AnyPgColumn, mailbox: AnyPgColumn) => admin ? undefined : and(
    or(isNull(campaign), inArray(campaign, myCampaignIds(user))),
    or(isNull(mailbox), inArray(mailbox, myMailboxIds(user))),
  );
  const [lists, enr, msgs, evs, inbound, blocked] = await Promise.all([
    db.select({ id: t.lists.id, name: t.lists.name }).from(t.listContacts).innerJoin(t.lists, eq(t.lists.id, t.listContacts.listId)).where(and(eq(t.listContacts.contactId, id), owned(user, ownerOf.lists))),
    db.select({ e: t.enrollments, campaign: t.campaigns.name }).from(t.enrollments).innerJoin(t.campaigns, eq(t.campaigns.id, t.enrollments.campaignId)).where(and(eq(t.enrollments.contactId, id), owned(user, ownerOf.campaigns))),
    db.select().from(t.messages).where(and(eq(t.messages.contactId, id), notOthers(t.messages.campaignId, t.messages.mailboxId))).orderBy(desc(t.messages.sentAt)),
    db.select().from(t.events).where(and(eq(t.events.contactId, id), notOthers(t.events.campaignId, t.events.mailboxId))).orderBy(desc(t.events.createdAt)).limit(200),
    db.select().from(t.inboundMessages).where(and(eq(t.inboundMessages.contactId, id), admin ? undefined : inArray(t.inboundMessages.mailboxId, myMailboxIds(user)))).orderBy(desc(t.inboundMessages.receivedAt)),
  ]).then(async (r) => [...r, await isSuppressed(c.email)] as const);

  type Item = { at: Date; kind: string; title: string; body?: string; bot?: string | null };
  const items: Item[] = [
    ...msgs.map((m) => ({ at: m.sentAt, kind: m.status === "bounced" ? "bounce" : m.status === "failed" ? "failed" : "sent", title: `Sent: ${m.subject}`, body: m.error || undefined })),
    ...evs.filter((e) => !["sent", "reply", "auto_reply", "bounce"].includes(e.type)).map((e) => ({
      at: e.createdAt, kind: e.type, title: e.type === "open" ? "Opened" : e.type === "click" ? `Clicked ${e.url}` : e.type === "unsubscribe" ? "Unsubscribed" : e.type, body: e.detail || undefined, bot: e.isBot ? e.botReason : null,
    })),
    ...inbound.map((i) => ({ at: i.receivedAt, kind: i.kind, title: `${i.kind === "bounce" ? "Bounce notice" : i.kind === "auto_reply" ? "Auto-reply" : i.kind === "unsubscribe" ? "Asked to stop" : "Reply"}: ${i.subject}`, body: i.snippet })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  const tone: Record<string, "blue" | "green" | "violet" | "red" | "amber" | "gray"> = { sent: "blue", open: "blue", click: "green", reply: "violet", auto_reply: "gray", bounce: "red", failed: "red", unsubscribe: "amber" };

  return (
    <>
      <PageHeader back={{ href: "/contacts", label: "Contacts" }} title={c.email}
        actions={!blocked && c.status !== "unsubscribed" && c.status !== "bounced" && c.createdBy === user.id ? <WriteTo to={personText({ email: c.email, name: [c.firstName, c.lastName].filter(Boolean).join(" ") })} /> : undefined}
        by={<OwnerNote viewer={user} by={[["Added by", c.createdBy]]} />}
        description={<span className="inline-flex items-center gap-2"><StatusBadge status={c.status} />{[c.firstName, c.lastName].filter(Boolean).join(" ")} {c.domain && `· ${c.domain}`}</span>} />
      {blocked && <div className="mb-4"><Notice tone="amber">On the do-not-contact list ({blocked}). This address is never emailed.</Notice></div>}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-3">
          <Card title="Timeline" description="Every email, open, click, reply and bounce for this contact." padded={false}>
            {items.length === 0 ? <p className="px-5 py-6 text-sm text-slate-500">Nothing sent yet.</p> : (
              <ol className="divide-y divide-slate-100">
                {items.map((i, n) => (
                  <li key={n} className="flex gap-3 px-5 py-3">
                    <span className="w-24 shrink-0 pt-0.5 text-xs tabular-nums text-slate-400">{fmtDate(i.at)}</span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={i.bot ? "gray" : tone[i.kind] || "gray"} title={i.bot || undefined}>{i.kind.replace("_", " ")}{i.bot ? " (bot?)" : ""}</Badge>
                        <span className="truncate text-sm text-slate-800">{i.title}</span>
                      </div>
                      {i.body && <p className="mt-1 text-xs text-slate-500">{i.body}</p>}
                      {i.bot && <p className="mt-0.5 text-xs text-slate-400">{i.bot}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>
          <Card title="Campaigns" padded={false}>
            {enr.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">Not in any campaign.</p> : (
              <ul className="divide-y divide-slate-100">
                {enr.map(({ e, campaign }) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                    <Link href={`/campaigns/${e.campaignId}`} className="font-medium text-slate-800 hover:text-brand-700">{campaign}</Link>
                    <StatusBadge status={e.status} />
                    <span className="text-xs text-slate-500">{e.statusReason || (e.nextSendAt ? `Step ${e.nextStep + 1} due ${fmtDate(e.nextSendAt)}` : "")}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-6 xl:col-span-2">
          <Card title="Details"><ContactForm c={c} /></Card>
          <Card title="Lists">
            {lists.length ? <div className="flex flex-wrap gap-2">{lists.map((l) => <Link key={l.id} href={`/contacts?list=${l.id}`}><Badge>{l.name}</Badge></Link>)}</div> : <p className="text-sm text-slate-500">Not in any list.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}

export default function ContactPage({ params }: PageProps<"/contacts/[id]">) {
  return <Suspense fallback={<PanelSkeleton rows={10} />}><Body params={params} /></Suspense>;
}
