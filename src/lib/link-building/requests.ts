// What a user asks of the admins for a submitted campaign: to improve it, or to delete it. An admin approves or rejects each request.
import "server-only";
import { aliasedTable, and, count, desc, eq, sql } from "drizzle-orm";
import { db, t } from "@/db";
import type { LinkCampaignStatus, LinkRequestKind, LinkRequestStatus } from "@/db/schema";
import { adminIds, notify } from "@/lib/notify";
import { isAdmin, isUuid, owned } from "@/lib/scope";
import { REQUEST_KIND, campaignCode, canRequest, decisionsFor, type Decision } from "./status";
import { LinkError, adminOnly, erase, lock, log, note, tellErased, type Actor, type Creator } from "./store";

const r = t.linkRequests;
/** Where admins review the requests. */
export const REQUESTS = "/link-building/all/requests";
const GONE = "This request no longer exists.";

/** Sends a request to the admins. Only the campaign's own user asks, and only once it is submitted; one of each kind can wait at a time. */
export async function createRequest(user: Actor, campaignId: string, kind: LinkRequestKind, message: string) {
  if (isAdmin(user)) throw new LinkError("An admin changes or deletes a campaign directly.", 403);
  if (!message) throw new LinkError(kind === "improvement" ? "Enter what should be improved." : "Enter why the campaign should be deleted.", 400);
  const [id, c] = await db.transaction(async (tx) => {
    const c = await lock(tx, campaignId, user);
    if (!canRequest(c.status)) throw new LinkError("This campaign is not submitted, so you can change or delete it yourself.", 409);
    if (await tx.$count(r, and(eq(r.campaignId, c.id), eq(r.kind, kind), eq(r.status, "pending")))) throw new LinkError(`Your ${kind} request for this campaign is already waiting for an admin.`, 409);
    const [row] = await tx.insert(r).values({ campaignId: c.id, campaignNumber: c.number, campaignName: c.name, userId: user.id, kind, message }).returning({ id: r.id });
    await note(tx, c.id, user.id, "request", `${REQUEST_KIND[kind]} requested`);
    await log(tx, user, `link.ask_${kind}`, c);
    return [row.id, c] as const;
  });
  await notify(await adminIds(), { kind: "link_campaign", title: `${REQUEST_KIND[kind]} requested for "${c.name}"`, body: `${campaignCode(c.number)}: ${message}`, href: REQUESTS });
  return { id };
}

const PAST: Record<Decision, string> = { approve: "approved", reject: "rejected", complete: "completed" };
/**
 * An admin's answer to a request. An approved deletion deletes the campaign in the same step, and its credits come back as with
 * any deletion. An approved improvement lets its user edit the campaign, and stays open until an admin completes it.
 */
export async function decideRequest(user: Actor, id: string, decision: Decision, reply: string): Promise<{ returned: number }> {
  adminOnly(user);
  if (decision === "reject" && !reply) throw new LinkError("Enter the reason. The user reads it.", 400);
  if (!isUuid(id)) throw new LinkError(GONE, 404);
  const [done, returned, asked] = await db.transaction(async (tx) => {
    // the campaign is locked first, as everywhere else, so a deletion at the same moment waits
    const [before] = await tx.select({ campaignId: r.campaignId }).from(r).where(eq(r.id, id));
    if (!before) throw new LinkError(GONE, 404);
    const c = before.campaignId ? await lock(tx, before.campaignId, user) : null;
    const [q] = await tx.select().from(r).where(eq(r.id, id)).for("update");
    if (!q) throw new LinkError(GONE, 404);
    if (!c || !decisionsFor(q.kind, q.status).includes(decision)) throw new LinkError("This request was already dealt with. Reload the page.", 409);
    const now = new Date();
    const [row] = await tx.update(r).set(decision === "complete" ? { status: "completed", completedAt: now, reply: reply || q.reply } : { status: decision === "approve" ? "approved" : "rejected", decidedBy: user.id, decidedAt: now, reply }).where(eq(r.id, id)).returning();
    await log(tx, user, `link.request_${decision}`, c, { kind: q.kind });
    if (decision === "approve" && q.kind === "deletion") return [row, ...(await erase(tx, user, c))] as const;
    await note(tx, c.id, user.id, "request", `${REQUEST_KIND[q.kind]} request ${PAST[decision]}${reply ? `: ${reply}` : ""}`);
    return [row, 0, []] as const;
  });
  const deleted = decision === "approve" && done.kind === "deletion";
  if (done.userId !== user.id) await notify([done.userId], {
    kind: "link_campaign", title: deleted ? `"${done.campaignName}" was deleted, as you asked` : `Your ${done.kind} request for "${done.campaignName}" was ${PAST[decision]}`,
    body: [reply, decision === "approve" && !deleted && "You can edit the campaign now: choose Edit Campaign in its menu."].filter(Boolean).join("\n"),
    href: deleted || decision === "approve" ? "/link-building" : `/link-building/${done.campaignId}`,
  });
  await tellErased(user, [...asked], done.userId);
  return { returned };
}

export type RequestItem = {
  id: string; kind: LinkRequestKind; status: LinkRequestStatus; message: string; reply: string; createdAt: Date; decidedAt: Date | null; completedAt: Date | null; number: number; name: string;
  /** null once the campaign is deleted */
  campaign: { id: string; status: LinkCampaignStatus; /** paid at its start, not link by link */ prepaid: boolean; business: string; links: number; posted: number } | null;
  /** for admins only: who asked, null when that user no longer exists, and the admin who answered */
  by?: Creator | null; decidedBy?: string | null;
};
/** The requests the viewer may see: their own, or everyone's for an admin. Open ones first, then the newest. */
export async function listRequests(user: Actor, limit: number): Promise<RequestItem[]> {
  const c = t.linkCampaigns, a = t.linkActivities, judge = aliasedTable(t.users, "judge");
  const rows = await db.select({
    id: r.id, kind: r.kind, status: r.status, message: r.message, reply: r.reply, createdAt: r.createdAt, decidedAt: r.decidedAt, completedAt: r.completedAt, number: r.campaignNumber, name: sql<string>`coalesce(${c.name}, ${r.campaignName})`,
    campaign: { id: c.id, status: c.status, prepaid: c.prepaid, business: c.businessName, links: c.links },
    posted: sql<number>`(select count(*) from ${a} where ${a.campaignId} = ${c.id} and ${a.source} = 'plan' and ${a.status} = 'posted')`.mapWith(Number),
    by: { id: t.users.id, name: t.users.name, email: t.users.email }, decidedBy: judge.name,
  }).from(r).leftJoin(c, eq(c.id, r.campaignId)).leftJoin(t.users, eq(t.users.id, r.userId)).leftJoin(judge, eq(judge.id, r.decidedBy)).where(owned(user, r.userId))
    .orderBy(sql`case when ${r.status} = 'pending' then 0 when ${r.status} = 'approved' and ${r.kind} = 'improvement' then 1 else 2 end`, desc(r.createdAt)).limit(limit);
  return rows.map(({ by, decidedBy, posted, campaign, ...x }) => ({ ...x, campaign: campaign && { ...campaign, posted }, ...(isAdmin(user) && { by, decidedBy }) }));
}
/** How many requests wait for an admin's decision. */
export async function pendingRequests(): Promise<number> {
  const [x] = await db.select({ n: count() }).from(r).where(eq(r.status, "pending"));
  return x.n;
}
