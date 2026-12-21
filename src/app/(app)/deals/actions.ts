"use server";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { DEAL_STAGES, type DealStage } from "@/db/schema";
import { audit, requireTool } from "@/lib/auth";
import { canSeeContact, canSeeDeal, isUuid, owned, ownerOf, type Viewer } from "@/lib/scope";
import { run, str } from "@/lib/action";
import { logDeal } from "@/lib/deals";
import { CURRENCIES, stageInfo } from "@/lib/deal-stages";
import { formatMoney } from "@/lib/price";
import type { ActionResult } from "@/components/forms";

const money = z.union([z.literal(""), z.string().regex(/^\d{1,9}(\.\d{1,2})?$/, "Prices are numbers like 80 or 79.50")]);
const url = z.union([z.literal(""), z.url("Enter a full URL starting with https://").max(2000)]);

function fields(f: FormData) {
  const v = z.object({
    website: z.string().min(2, "Website is required").max(300),
    stage: z.enum(DEAL_STAGES),
    currency: z.enum(CURRENCIES),
    quotedPrice: money, finalPrice: money,
    client: z.string().max(300), targetUrl: url, publishedUrl: url, notes: z.string().max(20_000),
  }).parse({
    website: str(f, "website").replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, ""), stage: str(f, "stage") || "contacted", currency: str(f, "currency") || "USD",
    quotedPrice: str(f, "quotedPrice").replace(/[,\s]/g, ""), finalPrice: str(f, "finalPrice").replace(/[,\s]/g, ""),
    client: str(f, "client"), targetUrl: str(f, "targetUrl"), publishedUrl: str(f, "publishedUrl"), notes: str(f, "notes"),
  });
  return { ...v, quotedPrice: v.quotedPrice || null, finalPrice: v.finalPrice || null };
}

/** The deal if the viewer may change it (their own; an admin: any), else an error. */
async function dealOf(user: Viewer, id: string) {
  const d = isUuid(id) ? await db.query.deals.findFirst({ where: and(eq(t.deals.id, id), owned(user, ownerOf.deals)) }) : undefined;
  if (!d) throw new Error("Deal not found.");
  return d;
}

export async function createDeal(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  let id = "";
  const res = await run(async () => {
    const v = fields(f);
    const email = str(f, "contactEmail").toLowerCase();
    let contactId = str(f, "contactId") || null;
    // a deal links only one of the user's own contacts
    if (contactId && !(await canSeeContact(user, contactId))) throw new Error("Contact not found.");
    if (!contactId && email) {
      const c = await db.query.contacts.findFirst({ where: and(sql`lower(${t.contacts.email}) = ${email}`, eq(t.contacts.createdBy, user.id)) });
      if (!c) throw new Error(`No contact with the email ${email}. Add the contact first, or leave the email empty.`);
      contactId = c.id;
    }
    const [d] = await db.insert(t.deals).values({ ...v, contactId, ownerId: user.id }).returning({ id: t.deals.id });
    id = d.id;
    await logDeal(id, user.id, "created", `Deal created at ${stageInfo(v.stage).label}`);
    await audit(user.id, "deal.create", { id, website: v.website });
  });
  if (res?.ok && id && str(f, "stay") !== "1") redirect(`/deals/${id}`);
  return res;
}

export async function updateDeal(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const id = str(f, "id");
    const before = await dealOf(user, id);
    const v = fields(f);
    const now = new Date();
    await db.update(t.deals).set({ ...v, updatedAt: now, ...(v.stage !== before.stage ? { stageChangedAt: now } : {}) }).where(eq(t.deals.id, id));
    const changes: string[] = [];
    if (v.stage !== before.stage) await logDeal(id, user.id, "stage", `${stageInfo(before.stage).label} → ${stageInfo(v.stage).label}`);
    const num = (x: string | null) => (x === null ? null : Number(x));
    if (num(v.quotedPrice) !== num(before.quotedPrice) || v.currency !== before.currency) changes.push(`quoted ${formatMoney(v.quotedPrice, v.currency)}`);
    if (num(v.finalPrice) !== num(before.finalPrice)) changes.push(`final ${formatMoney(v.finalPrice, v.currency)}`);
    if (changes.length) await logDeal(id, user.id, "price", `Price: ${changes.join(", ")}`);
    if (v.publishedUrl && v.publishedUrl !== before.publishedUrl) await logDeal(id, user.id, "note", `Published at ${v.publishedUrl}`);
    return "Deal saved.";
  });
}

/** Board drag & drop. */
export async function moveDeal(id: string, stage: DealStage): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    if (!DEAL_STAGES.includes(stage)) throw new Error("Unknown stage.");
    const before = await dealOf(user, id);
    if (before.stage === stage) return;
    await db.update(t.deals).set({ stage, stageChangedAt: new Date(), updatedAt: new Date() }).where(eq(t.deals.id, id));
    await logDeal(id, user.id, "stage", `${stageInfo(before.stage).label} → ${stageInfo(stage).label}`);
  });
}

export async function addDealNote(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const text = str(f, "text");
    if (!text) throw new Error("Write a note first.");
    if (!(await canSeeDeal(user, str(f, "id")))) throw new Error("Deal not found.");
    await logDeal(str(f, "id"), user.id, "note", text);
  });
}

export async function deleteDeal(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  const res = await run(async () => {
    const { id } = await dealOf(user, str(f, "id"));
    await db.delete(t.deals).where(eq(t.deals.id, id));
    await audit(user.id, "deal.delete", { id: str(f, "id") });
  });
  if (res?.ok) redirect("/deals");
  return res;
}
