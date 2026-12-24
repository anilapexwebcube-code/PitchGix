// CSV reports of a Link Building campaign. An admin generates one, looks it over and publishes it; only then its user can get it.
import "server-only";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { notify } from "@/lib/notify";
import { isAdmin } from "@/lib/scope";
import { getSettings } from "@/lib/settings";
import { reportRows } from "./links";
import { campaignCode } from "./status";
import { LinkError, lock, log, note, today, visible, type Actor } from "./store";

const r = t.linkReports, c = t.linkCampaigns;
const GONE = "This report no longer exists. Reload the page.";
/** The reports of a campaign the viewer may see; users only see published ones. */
const readable = (user: Actor, id: string) => and(visible(user, id), eq(r.campaignId, id), isAdmin(user) ? undefined : isNotNull(r.publishedAt));

export type Report = { id: string; name: string; links: number; createdAt: Date; publishedAt: Date | null };
export async function listReports(user: Actor, id: string): Promise<Report[]> {
  return db.select({ id: r.id, name: r.name, links: sql<number>`jsonb_array_length(${r.rows}) - 1`.mapWith(Number), createdAt: r.createdAt, publishedAt: r.publishedAt })
    .from(r).innerJoin(c, eq(c.id, r.campaignId)).where(readable(user, id)).orderBy(desc(r.createdAt));
}
export async function readReport(user: Actor, id: string, reportId: string) {
  const [x] = await db.select({ name: r.name, rows: r.rows }).from(r).innerJoin(c, eq(c.id, r.campaignId)).where(and(readable(user, id), eq(r.id, reportId)));
  if (!x) throw new LinkError(GONE, 404);
  return x;
}

/** Keeps the links of the campaign as they are now. */
export async function generateReport(user: Actor, id: string): Promise<{ id: string }> {
  const [campaign] = await db.select({ number: c.number, name: c.name, business: c.businessName }).from(c).where(visible(user, id));
  if (!campaign) throw new LinkError("This campaign no longer exists.", 404);
  const code = campaignCode(campaign.number), rows = await reportRows(user, { id, code, business: campaign.business });
  if (rows.length < 2) throw new LinkError("This campaign has no links to report yet.", 409);
  const day = today((await getSettings()).timezone);
  return db.transaction(async (tx) => {
    const locked = await lock(tx, id, user);
    const [row] = await tx.insert(r).values({ campaignId: id, name: `${code} report ${day}`, rows, createdBy: user.id }).returning({ id: r.id });
    await note(tx, id, user.id, "report", `Report generated with ${rows.length - 1} links`.replace(" 1 links", " 1 link"));
    await log(tx, user, "link.report", locked);
    return row;
  });
}

export async function publishReport(user: Actor, id: string, reportId: string, published: boolean) {
  const campaign = await db.transaction(async (tx) => {
    const x = await lock(tx, id, user);
    const [row] = await tx.update(r).set(published ? { publishedAt: new Date(), publishedBy: user.id } : { publishedAt: null, publishedBy: null }).where(and(eq(r.id, reportId), eq(r.campaignId, id))).returning({ name: r.name });
    if (!row) throw new LinkError(GONE, 404);
    await note(tx, id, user.id, "report", `${row.name} ${published ? "published" : "taken back"}`);
    return x;
  });
  if (published && campaign.ownerId !== user.id) await notify([campaign.ownerId], { kind: "link_campaign", title: `A report for "${campaign.name}" is ready`, body: "Open the campaign to download it.", href: `/link-building/${id}` });
}

export async function deleteReport(user: Actor, id: string, reportId: string) {
  await db.transaction(async (tx) => {
    await lock(tx, id, user);
    const [row] = await tx.delete(r).where(and(eq(r.id, reportId), eq(r.campaignId, id))).returning({ name: r.name });
    if (!row) throw new LinkError(GONE, 404);
    await note(tx, id, user.id, "report", `${row.name} deleted`);
  });
}
