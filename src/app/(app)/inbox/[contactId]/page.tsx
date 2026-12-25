import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { isAdmin, isUuid, myCampaignIds, myMailboxIds, owned, ownerOf } from "@/lib/scope";
import { htmlToText, variableValues } from "@/lib/template";
import { copiesOfMessages } from "@/lib/compose";
import { visibleTo } from "@/lib/reply-desk";
import { aiEnabled } from "@/lib/ai";
import type { PickerReply } from "@/lib/saved-replies";
import { stripQuoted } from "@/lib/price";
import { openDealFor } from "@/lib/deals";
import { stageInfo } from "@/lib/deal-stages";
import { InlineAction } from "@/components/forms";
import { Badge, Card, Notice, PageHeader, PanelSkeleton, cx, fmtDate } from "@/components/ui";
import { DealForm } from "../../deals/deal-form";
import { DealActivity } from "../../deals/deal-activity";
import { markUnread, setConversationDone } from "../actions";
import { ReplyComposer } from "../reply-composer";
import { MessageTools, SentBody, ShowOriginal, ThreadBar, type SentFile } from "../thread-tools";
import { mailReady } from "@/lib/webmail/ready";
import { fileSize } from "@/lib/webmail/shared";
import { myLabels, threadState } from "@/lib/webmail/threads";
import { filesOfMessages } from "@/lib/webmail/files";
import { actOnContacts, boxMailsOf, pushMine } from "@/lib/webmail/box";

/** "USD 120" from a numeric column value; "" when empty. */
const money = (cur: string, v: string | null) => (v ? `${cur} ${Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "");
import { OwnerNote } from "@/components/owner";
import { PersonCard } from "@/components/person-card";

export const metadata = { title: "Conversation" };

type Item =
  | { kind: "out"; id: string; at: Date; subject: string; text: string; from: string; status: string; manual: boolean; copies: string; opens: number; clicks: number; html: string; files: SentFile[]; mine: boolean; box?: boolean }
  | { kind: "in"; id: string; at: Date; subject: string; text: string; from: string; type: string; price: string | null; mine: boolean; box?: boolean };

async function Body({ params }: { params: Promise<{ contactId: string }> }) {
  const user = await requireTool("outreach");
  const { contactId } = await params;
  if (!isUuid(contactId)) notFound();
  // only the viewer's own contact (an admin: anyone's)
  const contact = await db.query.contacts.findFirst({ where: and(eq(t.contacts.id, contactId), owned(user, ownerOf.contacts)) });
  if (!contact) notFound();
  // and only mail of the viewer's own mailboxes / campaigns, and the viewer's own deal
  const admin = isAdmin(user);
  const myInbound = admin ? undefined : inArray(t.inboundMessages.mailboxId, myMailboxIds(user));

  const [out, inbound, mailboxes, deal, saved, aiOn] = await Promise.all([
    db.select({ m: t.messages, mailbox: t.mailboxes.email }).from(t.messages)
      .leftJoin(t.mailboxes, eq(t.mailboxes.id, t.messages.mailboxId))
      .where(and(
        eq(t.messages.contactId, contactId), inArray(t.messages.status, ["sent", "bounced"]),
        admin ? undefined : or(inArray(t.messages.mailboxId, myMailboxIds(user)), inArray(t.messages.campaignId, myCampaignIds(user))),
      )).orderBy(asc(t.messages.sentAt)).limit(200),
    db.select().from(t.inboundMessages).where(and(eq(t.inboundMessages.contactId, contactId), myInbound)).orderBy(asc(t.inboundMessages.receivedAt)).limit(200),
    // a reply goes out only from one of the viewer's own mailboxes
    db.select({ id: t.mailboxes.id, email: t.mailboxes.email, status: t.mailboxes.status, fromName: t.mailboxes.fromName }).from(t.mailboxes).where(owned(user, ownerOf.mailboxes)).orderBy(t.mailboxes.email),
    openDealFor(contactId, admin ? undefined : user.id).then(async (d) => d ?? (await db.query.deals.findFirst({ where: and(eq(t.deals.contactId, contactId), owned(user, ownerOf.deals)), orderBy: desc(t.deals.createdAt) }))),
    db.select().from(t.savedReplies).where(visibleTo(user.id)).orderBy(desc(t.savedReplies.useCount)).limit(500),
    aiEnabled(),
  ]);
  const unread = inbound.some((m) => m.kind === "reply" && !m.readAt);
  if (unread) {
    after(async () => {
      await db.update(t.inboundMessages).set({ readAt: new Date() })
        .where(and(eq(t.inboundMessages.contactId, contactId), eq(t.inboundMessages.kind, "reply"), isNull(t.inboundMessages.readAt), myInbound));
      if (contact.createdBy === user.id) { await actOnContacts(user.id, [contactId], "read"); await pushMine(user.id); }
    });
  }

  const copies = await copiesOfMessages(out.filter(({ m }) => m.sentByUserId && !m.campaignId).map(({ m }) => m.id));
  const mineBoxes = new Set((await db.select({ id: t.mailboxes.id }).from(t.mailboxes).where(eq(t.mailboxes.ownerId, user.id))).map((m) => m.id));
  const own = contact.createdBy === user.id, ready = await mailReady();
  const [state, labels, files, others] = await Promise.all([ready ? threadState(contactId) : null, own ? myLabels(user.id) : [], filesOfMessages(user.id, out.filter(({ m }) => m.sentByUserId).map(({ m }) => m.id)),
    // written or received in Gmail itself, in the same conversation: only its owner sees those
    own ? boxMailsOf(user.id, contactId) : []]);
  const items: Item[] = [
    ...out.map(({ m, mailbox }): Item => ({
      kind: "out", id: m.id, at: m.sentAt, subject: m.subject, text: stripQuoted(htmlToText(m.bodyHtml)), from: mailbox ?? "",
      status: m.status, manual: !!m.sentByUserId, copies: copies.get(m.id) ?? "", opens: m.openCount, clicks: m.clickCount,
      html: m.sentByUserId && /<(b|strong|i|em|u|s|a|ul|ol|img|h2|span|blockquote)\b/i.test(m.bodyHtml) ? m.bodyHtml : "", files: files.filter((f) => f.messageId === m.id).map((f) => ({ id: f.id, name: f.name, size: fileSize(f.size), gone: f.gone })), mine: !!m.mailboxId && mineBoxes.has(m.mailboxId),
    })),
    ...inbound.map((m): Item => ({
      kind: "in", id: m.id, at: m.receivedAt, subject: m.subject, text: m.bodyText || m.snippet, from: m.fromName ? `${m.fromName} <${m.fromEmail}>` : m.fromEmail,
      type: m.kind, price: m.priceMentioned, mine: mineBoxes.has(m.mailboxId),
    })),
    ...others.map(({ m, email }): Item => m.out
      ? { kind: "out", id: m.id, at: m.at, subject: m.subject, text: m.snippet, from: `${email}, not from PitchGix`, status: "sent", manual: true, copies: m.to ? `To: ${m.to}` : "", opens: 0, clicks: 0, html: "", files: [], mine: true, box: true }
      : { kind: "in", id: m.id, at: m.at, subject: m.subject, text: m.snippet, from: m.fromName ? `${m.fromName} <${m.fromEmail}>` : m.fromEmail, type: "reply", price: null, mine: true, box: true }),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  const lastReply = [...inbound].reverse().find((m) => m.kind === "reply");
  const name = [contact.firstName, contact.lastName].join(" ").trim();
  const lastIn = lastReply?.receivedAt.getTime() ?? 0;
  const lastOut = out.length ? out[out.length - 1].m.sentAt.getTime() : 0;
  const done = !!contact.inboxDoneAt && contact.inboxDoneAt.getTime() >= lastIn;
  const st = deal ? stageInfo(deal.stage) : null, blocked = contact.status === "unsubscribed" || contact.status === "bounced";
  const pickerReplies: PickerReply[] = saved.map((r) => ({
    id: r.id, title: r.title, category: r.category, shortcut: r.shortcut, body: r.body,
    mine: r.createdBy === user.id, personal: r.visibility === "personal", uses: r.useCount,
  }));
  const values: Record<string, string> = {
    ...variableValues(contact, {}),
    deal_website: deal?.website ?? "",
    quoted_price: deal ? money(deal.currency, deal.quotedPrice) : "",
    final_price: deal ? money(deal.currency, deal.finalPrice) : "",
    client: deal?.client ?? "",
    target_url: deal?.targetUrl ?? "",
    published_url: deal?.publishedUrl ?? "",
  };

  return (
    <>
      <PageHeader back={{ href: "/inbox", label: "Inbox" }} title={name || contact.email} by={<OwnerNote viewer={user} by={[["Contact added by", contact.createdBy]]} />}
        description={<span className="inline-flex flex-wrap items-center gap-2">
          <PersonCard kind="contact" id={contact.id} name={name || contact.email} href={`/contacts/${contact.id}`} className="hover:underline">{contact.email}</PersonCard>
          {contact.domain && <span className="text-slate-400">· {contact.domain}</span>}
          {st && deal && <Link href={`/deals/${deal.id}`} className={cx("pgx-label rounded-full px-2 py-0.5 text-xs font-medium", st.tone)}>{st.label}</Link>}
        </span>}
        actions={!own && <>
          <InlineAction action={markUnread} fields={{ contactId }} label="Mark unread" variant="ghost" />
          {done
            ? <InlineAction action={setConversationDone} fields={{ contactId, done: "0" }} label="Reopen" />
            : <InlineAction action={setConversationDone} fields={{ contactId, done: "1" }} label="Mark done" />}
        </>} />
      {own && <ThreadBar key={contactId} id={contactId} labels={labels} ready={ready} replied={!!lastReply} state={{
        starred: !!state?.starredAt, important: state?.important ?? (lastReply?.ai?.priority === "urgent" || lastReply?.ai?.priority === "high"), archived: done && !!lastReply,
        trashed: !!state?.trashedAt && state.trashedAt.getTime() >= (lastIn || lastOut), spam: !!state?.spamAt, snoozed: state?.snoozedUntil && (!lastIn || !state.snoozedAt || state.snoozedAt.getTime() >= lastIn) ? state.snoozedUntil.toISOString() : null,
        labels: state?.labels ?? [],
      }} />}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-4">
          {items.map((it) => it.kind === "out" ? (
            <div key={it.id} className="ml-8 rounded-xl border border-[var(--pgx-card-border)] bg-brand-50/60 p-4">
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-xs text-slate-500">
                <span><b className="text-slate-700">{it.manual ? "You" : "Campaign"}</b> from {it.from}{it.status === "bounced" && <span className="ml-2 text-red-600">bounced</span>}</span>
                <span className="flex items-center gap-2 tabular-nums">{fmtDate(it.at)}{it.opens > 0 && ` · opened ${it.opens}×`}{it.clicks > 0 && ` · ${it.clicks} click${it.clicks > 1 ? "s" : ""}`}{ready && it.mine && <MessageTools kind={it.box ? "box" : "out"} id={it.id} blocked={blocked} />}</span>
              </div>
              {it.copies && <p className="mb-1 break-words text-xs text-slate-500">{it.copies}</p>}
              <p className="text-sm font-medium text-slate-800">{it.subject || "(no subject)"}</p>
              {it.box ? <ShowOriginal id={it.id}><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{it.text}</p></ShowOriginal> : <SentBody html={it.html} files={it.files}><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{it.text}</p></SentBody>}
            </div>
          ) : (
            <div key={it.id} className={cx("mr-8 rounded-xl border bg-surface p-4 shadow-sm", it.type === "reply" ? "border-slate-200" : "border-dashed border-slate-300")}>
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-xs text-slate-500">
                <span><b className="text-slate-700">{it.from}</b>
                  {it.type === "auto_reply" && <Badge tone="gray">Auto-reply</Badge>}
                  {it.type === "unsubscribe" && <Badge tone="amber">Asked to stop</Badge>}
                  {it.type === "bounce" && <Badge tone="red">Bounce</Badge>}
                </span>
                <span className="flex items-center gap-2 tabular-nums">{fmtDate(it.at)}{ready && it.mine && it.type === "reply" && <MessageTools kind={it.box ? "box" : "in"} id={it.id} blocked={blocked} />}</span>
              </div>
              <p className="text-sm font-medium text-slate-800">{it.subject || "(no subject)"}</p>
              {it.mine && it.type === "reply" ? <ShowOriginal id={it.id}><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{it.text}</p></ShowOriginal> : <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{it.text}</p>}
              {it.price && <p className="mt-2"><Badge tone="blue">Price mentioned: {it.price}</Badge></p>}
            </div>
          ))}

          {lastReply ? (
            blocked ? (
              <Notice tone="amber">This contact is {contact.status}, so PitchGix will not email them.</Notice>
            ) : (
              <Card title={lastOut > lastIn ? "Send another reply" : "Reply"}>
                <ReplyComposer contactId={contact.id} mailboxes={mailboxes} defaultMailboxId={lastReply.mailboxId} values={values}
                  replies={pickerReplies} ai={{ enabled: aiOn, isAdmin: user.role === "admin", analysis: lastReply.ai ?? null }} placeholder={`Hi ${contact.firstName || "there"},\n\nType / to use a saved reply.`}
                  footer={<p className="text-xs text-slate-500">Sent as a reply in the same thread, with the mailbox signature and their last message quoted below. No tracking is added.</p>} />
              </Card>
            )
          ) : <Notice tone="blue">No reply from this contact yet. When they answer, it appears here and you can reply.</Notice>}
        </div>

        <div className="space-y-6">
          <Card title={deal ? "Deal" : "Start a deal"} actions={deal && <Link href={`/deals/${deal.id}`} className="text-xs font-medium text-brand-700 hover:underline">Open</Link>}>
            {lastReply?.priceMentioned && deal && !deal.quotedPrice && (
              <p className="mb-3 text-xs text-indigo-700">Their last reply mentions {lastReply.priceMentioned}.</p>
            )}
            <DealForm compact contactId={deal ? undefined : contact.id} stay
              deal={deal ?? { website: contact.domain || contact.website || contact.email.split("@")[1], stage: lastReply ? "replied" : "contacted" }} />
          </Card>
          {deal && <Card title="Deal activity"><DealActivity dealId={deal.id} /></Card>}
        </div>
      </div>
    </>
  );
}

export default function ConversationPage({ params }: PageProps<"/inbox/[contactId]">) {
  return <Suspense fallback={<PanelSkeleton rows={10} />}><Body params={params} /></Suspense>;
}
