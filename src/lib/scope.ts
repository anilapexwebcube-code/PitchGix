// Who may see which data.
//
// Every user's data is private: a member sees and changes only what they own (contacts, lists,
// templates, mailboxes, campaigns, inbox, deals, reply desk, GMB clients, audits and grid scans).
// An admin sees everyone's data. Rows a user owns are marked by an owner column (owner_id,
// created_by or user_id); rows below them (a campaign's messages, an audit's issues, a mailbox's
// inbound mail) belong to whoever owns the row above.
//
// Use these helpers in every query that reads or changes such data, including lookups by id:
// an id in a URL or a form is never proof that the row is the user's.

import { and, eq, inArray, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { db, t } from "@/db";

export type Viewer = { id: string; role: "admin" | "member" };

export const isAdmin = (viewer: Viewer) => viewer.role === "admin";

/** Filter for rows the viewer owns; no filter for an admin. Combine with and(...). */
export function owned(viewer: Viewer, ownerColumn: AnyPgColumn): SQL | undefined {
  return isAdmin(viewer) ? undefined : eq(ownerColumn, viewer.id);
}

/** The id of the row if the viewer may see it, else null. One indexed lookup. */
async function ownsRow(viewer: Viewer, table: PgTable, idColumn: AnyPgColumn, ownerColumn: AnyPgColumn, id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  const [row] = await db.select({ id: idColumn }).from(table).where(and(eq(idColumn, id), owned(viewer, ownerColumn))).limit(1);
  return !!row;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

// ---- owner columns of the tables that have one ----
export const ownerOf = {
  mailboxes: t.mailboxes.ownerId,
  contacts: t.contacts.createdBy,
  lists: t.lists.createdBy,
  templates: t.templates.createdBy,
  campaigns: t.campaigns.ownerId,
  linkCampaigns: t.linkCampaigns.ownerId,
  deals: t.deals.ownerId,
  knowledgeFacts: t.knowledgeFacts.createdBy,
  deskQueries: t.deskQueries.userId,
  gmbClients: t.gmbClients.createdBy,
  gridSchedules: t.gridSchedules.createdBy,
  gridScans: t.gridScans.createdBy,
} as const;

export const canSeeMailbox = (v: Viewer, id: string) => ownsRow(v, t.mailboxes, t.mailboxes.id, t.mailboxes.ownerId, id);
export const canSeeContact = (v: Viewer, id: string) => ownsRow(v, t.contacts, t.contacts.id, t.contacts.createdBy, id);
export const canSeeList = (v: Viewer, id: string) => ownsRow(v, t.lists, t.lists.id, t.lists.createdBy, id);
export const canSeeTemplate = (v: Viewer, id: string) => ownsRow(v, t.templates, t.templates.id, t.templates.createdBy, id);
export const canSeeCampaign = (v: Viewer, id: string) => ownsRow(v, t.campaigns, t.campaigns.id, t.campaigns.ownerId, id);
export const canSeeDeal = (v: Viewer, id: string) => ownsRow(v, t.deals, t.deals.id, t.deals.ownerId, id);
export const canSeeKnowledgeFact = (v: Viewer, id: string) => ownsRow(v, t.knowledgeFacts, t.knowledgeFacts.id, t.knowledgeFacts.createdBy, id);
export const canSeeDeskQuery = (v: Viewer, id: string) => ownsRow(v, t.deskQueries, t.deskQueries.id, t.deskQueries.userId, id);
export const canSeeGmbClient = (v: Viewer, id: string) => ownsRow(v, t.gmbClients, t.gmbClients.id, t.gmbClients.createdBy, id);
export const canSeeGridSchedule = (v: Viewer, id: string) => ownsRow(v, t.gridSchedules, t.gridSchedules.id, t.gridSchedules.createdBy, id);
export const canSeeGridScan = (v: Viewer, id: string) => ownsRow(v, t.gridScans, t.gridScans.id, t.gridScans.createdBy, id);

/** An audit belongs to whoever owns its client. */
export async function canSeeAudit(v: Viewer, auditId: string): Promise<boolean> {
  if (!isUuid(auditId)) return false;
  const [row] = await db.select({ id: t.gmbAudits.id }).from(t.gmbAudits)
    .innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbAudits.clientId))
    .where(and(eq(t.gmbAudits.id, auditId), owned(v, t.gmbClients.createdBy))).limit(1);
  return !!row;
}

/** Keeps only the ids the viewer owns (for bulk actions that take a list of ids). */
export async function ownedIds(v: Viewer, table: "contacts" | "lists" | "mailboxes" | "templates" | "campaigns" | "deals", ids: readonly unknown[]): Promise<string[]> {
  const clean = [...new Set(ids.filter(isUuid))];
  if (!clean.length) return [];
  const tables = { contacts: t.contacts, lists: t.lists, mailboxes: t.mailboxes, templates: t.templates, campaigns: t.campaigns, deals: t.deals };
  const tb = tables[table];
  const rows = await db.select({ id: tb.id }).from(tb).where(and(inArray(tb.id, clean), owned(v, ownerOf[table]))).limit(clean.length);
  return rows.map((r) => r.id);
}

/** Sub-query of the viewer's mailbox ids, for tables keyed by mailbox (inbound mail, messages). */
export const myMailboxIds = (v: Viewer) => db.select({ id: t.mailboxes.id }).from(t.mailboxes).where(eq(t.mailboxes.ownerId, v.id));
/** Sub-query of the viewer's contact ids. */
export const myContactIds = (v: Viewer) => db.select({ id: t.contacts.id }).from(t.contacts).where(eq(t.contacts.createdBy, v.id));
/** Sub-query of the viewer's campaign ids. */
export const myCampaignIds = (v: Viewer) => db.select({ id: t.campaigns.id }).from(t.campaigns).where(eq(t.campaigns.ownerId, v.id));

/** Filter for rows whose `column` points at one of the viewer's rows (no filter for an admin). */
export function inMine(v: Viewer, column: AnyPgColumn, sub: (v: Viewer) => ReturnType<typeof myMailboxIds>): SQL | undefined {
  return isAdmin(v) ? undefined : inArray(column, sub(v));
}
