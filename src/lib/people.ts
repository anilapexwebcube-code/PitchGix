// What the hover cards say about a contact or a user (src/components/person-card.tsx). Read when a card opens, so a
// list of names costs nothing. The caller has checked the sign-in; whose data it is, is checked here.
import "server-only";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db, t } from "@/db";
import type { CurrentUser } from "./auth";
import { isAdmin, isUuid, myCampaignIds, myMailboxIds, owned, ownerOf } from "./scope";
import { isSuppressed } from "./suppression";
import { glanceUser } from "./users/list";

const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);

/** One contact: only the viewer's own, and of its history only what came from the viewer's lists, campaigns and mailboxes (an admin: all). */
export async function contactCard(viewer: CurrentUser, id: string) {
  if (!isUuid(id) || !viewer.tools.includes("outreach")) return null;
  const c = t.contacts;
  const [row] = await db.select({
    email: c.email, first: c.firstName, last: c.lastName, company: c.company, phone: c.phone, website: c.website, domain: c.domain, status: c.status,
    tags: c.tags, notes: c.notes, addedAt: c.createdAt, ownerId: c.createdBy, owner: t.users.name,
  }).from(c).leftJoin(t.users, eq(t.users.id, c.createdBy)).where(and(eq(c.id, id), owned(viewer, ownerOf.contacts))).limit(1);
  if (!row) return null;
  const admin = isAdmin(viewer), m = t.messages, i = t.inboundMessages;
  const mine = (campaign: AnyPgColumn, mailbox: AnyPgColumn) => admin ? undefined : and(
    or(isNull(campaign), inArray(campaign, myCampaignIds(viewer))),
    or(isNull(mailbox), inArray(mailbox, myMailboxIds(viewer))),
  );
  const [lists, campaigns, [sent], [got], blocked] = await Promise.all([
    db.select({ name: t.lists.name }).from(t.listContacts).innerJoin(t.lists, eq(t.lists.id, t.listContacts.listId)).where(and(eq(t.listContacts.contactId, id), owned(viewer, ownerOf.lists))).orderBy(t.lists.name).limit(20),
    db.select({ name: t.campaigns.name }).from(t.enrollments).innerJoin(t.campaigns, eq(t.campaigns.id, t.enrollments.campaignId)).where(and(eq(t.enrollments.contactId, id), owned(viewer, ownerOf.campaigns))).orderBy(t.campaigns.name).limit(20),
    db.select({ n: sql<number>`count(*)::int`, last: sql<string | null>`max(${m.sentAt})` }).from(m).where(and(eq(m.contactId, id), inArray(m.status, ["sent", "bounced"]), mine(m.campaignId, m.mailboxId))),
    db.select({ n: sql<number>`count(*)::int`, last: sql<string | null>`max(${i.receivedAt})` }).from(i).where(and(eq(i.contactId, id), eq(i.kind, "reply"), admin ? undefined : inArray(i.mailboxId, myMailboxIds(viewer)))),
    isSuppressed(row.email),
  ]);
  const { first, last, notes, ownerId, owner, addedAt, ...rest } = row;
  return {
    ...rest, name: [first, last].join(" ").trim(), notes: notes.trim().slice(0, 160), addedAt: iso(addedAt)!,
    lists: lists.map((x) => x.name), campaigns: campaigns.map((x) => x.name),
    sent: sent.n, lastSentAt: iso(sent.last), replies: got.n, lastReplyAt: iso(got.last), blocked: !!blocked,
    addedBy: !admin ? null : ownerId === viewer.id ? "you" : owner ?? "a removed user",
  };
}

/** One user with their numbers. Admins only: a member never learns about other users. */
export async function userCard(viewer: CurrentUser, id: string) {
  if (!isAdmin(viewer)) return null;
  const u = await glanceUser(viewer, id);
  return u && {
    name: u.name, email: u.email, role: u.role, team: u.team, active: u.active, you: u.id === viewer.id,
    businesses: u.businesses, checks: u.checks, contacts: u.contacts, campaigns: u.campaigns, waiting: u.waiting,
    lastActiveAt: iso(u.last_active_at), joinedAt: iso(u.created_at)!,
  };
}

export type ContactCard = NonNullable<Awaited<ReturnType<typeof contactCard>>>;
export type UserCard = NonNullable<Awaited<ReturnType<typeof userCard>>>;
