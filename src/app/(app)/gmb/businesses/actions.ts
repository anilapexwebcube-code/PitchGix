"use server";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { audit, requireAnyTool } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { isUuid, owned } from "@/lib/scope";
import { listingIds, listingIndex } from "@/lib/gmb/business-match";
import { BUSINESS_TOOLS } from "@/lib/tools";
import type { ActionResult } from "@/components/forms";

/** Adds the business of one of the viewer's grid scans to their businesses. */
export async function addFromScan(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAnyTool(BUSINESS_TOOLS);
  let newId: string | null = null;
  const r = await run(async () => {
    const scanId = str(f, "scanId");
    if (!isUuid(scanId)) throw new Error("That scan no longer exists.");
    // only one of the user's own scans (an admin: anyone's, and the business goes to the scan's owner)
    const [scan] = await db.select({ biz: t.gridScans.config, owner: t.gridScans.createdBy }).from(t.gridScans)
      .where(and(eq(t.gridScans.id, scanId), owned(u, t.gridScans.createdBy))).limit(1);
    if (!scan) throw new Error("That scan no longer exists.");
    const b = scan.biz.business, owner = scan.owner ?? u.id;
    const existing = await db.select({ id: t.gmbClients.id, name: t.gmbClients.name, placeId: t.gmbClients.placeId, mapsUrl: t.gmbClients.mapsUrl })
      .from(t.gmbClients).where(eq(t.gmbClients.createdBy, owner)).limit(2000);
    const hit = listingIndex(existing.map((c) => ({ ...c, ids: listingIds(c) })))(listingIds(b));
    if (hit) { newId = hit.id; return; }
    const city = b.address.split(",").map((s) => s.trim()).filter(Boolean).at(-2) ?? "";
    const mapsUrl = b.cid ? `https://maps.google.com/?cid=${b.cid}` : /^https:\/\/(www\.)?google\.[a-z.]+\/maps\//.test(b.mapsUrl) ? b.mapsUrl : "";
    const [row] = await db.insert(t.gmbClients).values({
      name: b.name.slice(0, 200), placeId: /^[A-Za-z0-9_-]{10,300}$/.test(b.placeId) ? b.placeId : "", mapsUrl,
      website: /^https?:\/\//i.test(b.website) ? b.website.slice(0, 500) : "", address: b.address.slice(0, 400), city: city.slice(0, 80),
      keywords: [...new Set(scan.biz.keywords.map((k) => k.trim()).filter(Boolean))].slice(0, 3), createdBy: owner,
    }).returning({ id: t.gmbClients.id });
    newId = row.id;
    await audit(u.id, "gmb.client.create", { id: row.id, from: "grid_scan" });
  });
  if (r?.ok && newId) redirect(`/gmb/businesses/${newId}`);
  return r;
}

/** Takes a business off the list. Only one without audits: those are deleted from the audit page. Scans stay. */
export async function removeBusiness(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAnyTool(BUSINESS_TOOLS);
  let gone = false;
  const r = await run(async () => {
    const id = str(f, "id");
    if (!isUuid(id)) throw new Error("That business no longer exists.");
    const done = await db.delete(t.gmbClients)
      .where(and(eq(t.gmbClients.id, id), owned(u, t.gmbClients.createdBy), sql`not exists (select 1 from ${t.gmbAudits} where ${t.gmbAudits.clientId} = ${t.gmbClients.id})`))
      .returning({ id: t.gmbClients.id });
    if (!done.length) throw new Error("This business has audits. Delete it from Business Profile audit, where its audits are.");
    gone = true;
    await audit(u.id, "gmb.client.delete", { id, from: "businesses" });
  });
  if (r?.ok && gone) redirect("/gmb/businesses");
  return r;
}
