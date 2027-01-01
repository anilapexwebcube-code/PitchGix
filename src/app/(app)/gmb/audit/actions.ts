"use server";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { audit, requireTool } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { randomToken } from "@/lib/crypto";
import { dropLink, guardNewLink, ownLink } from "@/lib/share-links/store";
import { retakeAuditCredit, takeAuditCredit } from "@/lib/gmb/audit-credits";
import { assignable, finishAudit, loadAudit, pendingSteps, runStep } from "@/lib/gmb/audits";
import { normalizeUrl } from "@/lib/gmb/safe-fetch";
import { placeDetails, searchPlaces, type PlaceDetails } from "@/lib/gmb/places";
import { STEPS, type ProfileEntry, type StepName, type YesNo } from "@/lib/gmb/types";
import type { ActionResult } from "@/components/forms";
import { notify } from "@/lib/notify";
import { checkDef } from "@/lib/gmb/checks";
import { ReviewInsightsSchema } from "@/lib/gmb/extension";
import { canSeeAudit, owned } from "@/lib/scope";
import { listingIds, listingIndex } from "@/lib/gmb/business-match";

const uuid = z.string().uuid();

function parseKeywords(raw: string): string[] {
  const list = [...new Set(raw.split(/[\n,]+/).map((k) => k.trim().replace(/\s+/g, " ")).filter(Boolean))];
  if (list.length > 3) throw new Error("Use at most 3 search terms.");
  if (list.some((k) => k.length > 80)) throw new Error("Keep each search term under 80 characters.");
  return list;
}

function cleanWebsite(raw: string): string {
  if (!raw.trim()) return "";
  return normalizeUrl(raw).toString();
}

function cleanMapsUrl(raw: string): string {
  const s = raw.trim();
  if (!s) return "";
  let u: URL;
  try { u = new URL(s); } catch { throw new Error("The Google Maps link is not a valid address."); }
  if (u.protocol !== "https:" || !/(^|\.)(google\.[a-z.]+|goo\.gl|g\.page|maps\.app\.goo\.gl)$/i.test(u.hostname)) {
    throw new Error("Paste a Google Maps link (google.com/maps…, maps.app.goo.gl/…, g.page/…).");
  }
  return u.toString();
}

const ClientForm = z.object({
  name: z.string().trim().min(1, "Enter the business name").max(200),
  website: z.string().max(500),
  mapsUrl: z.string().max(2000),
  phone: z.string().trim().max(40),
  address: z.string().trim().max(400),
  city: z.string().trim().max(80),
  keywords: z.string().max(400),
  notes: z.string().trim().max(4000),
  placeId: z.string().trim().regex(/^([A-Za-z0-9_-]{10,300})?$/, "Pick the business again from the Google search."),
});

export async function saveClient(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool("gmb_audit");
  let newId: string | null = null, already = false;
  const r = await run(async () => {
    const v = ClientForm.parse(Object.fromEntries(["name", "website", "mapsUrl", "phone", "address", "city", "keywords", "notes", "placeId"].map((k) => [k, str(f, k)])));
    const values = {
      name: v.name, website: cleanWebsite(v.website), mapsUrl: cleanMapsUrl(v.mapsUrl), phone: v.phone, address: v.address,
      city: v.city, keywords: parseKeywords(v.keywords), notes: v.notes, placeId: v.placeId, updatedAt: new Date(),
    };
    const id = str(f, "id");
    if (id) {
      uuid.parse(id);
      const done = await db.update(t.gmbClients).set(values).where(and(eq(t.gmbClients.id, id), owned(u, t.gmbClients.createdBy))).returning({ id: t.gmbClients.id });
      if (!done.length) throw new Error("That client no longer exists.");
      return "Client saved.";
    }
    // the same Google listing (Place ID or Maps link) already in this user's list: open that one instead
    const ids = listingIds({ placeId: values.placeId, mapsUrl: values.mapsUrl, name: values.name });
    if (ids.placeId || ids.cid) {
      const mine = await db.select({ id: t.gmbClients.id, name: t.gmbClients.name, placeId: t.gmbClients.placeId, mapsUrl: t.gmbClients.mapsUrl })
        .from(t.gmbClients).where(eq(t.gmbClients.createdBy, u.id)).limit(5000);
      const hit = listingIndex(mine.map((c) => ({ ...c, ids: listingIds(c) })))(ids);
      if (hit && (hit.ids.placeId || hit.ids.cid)) { newId = hit.id; already = true; return; }
    }
    const [row] = await db.insert(t.gmbClients).values({ ...values, createdBy: u.id }).returning({ id: t.gmbClients.id });
    newId = row.id;
    await audit(u.id, "gmb.client.create", { id: row.id });
  });
  if (r?.ok && newId) redirect(`/gmb/audit/${newId}${already ? "?already=1" : ""}`);
  return r;
}

export async function deleteClient(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool("gmb_audit");
  const id = uuid.parse(str(f, "id"));
  const r = await run(async () => {
    const gone = await db.delete(t.gmbClients).where(and(eq(t.gmbClients.id, id), owned(u, t.gmbClients.createdBy))).returning({ id: t.gmbClients.id });
    if (!gone.length) throw new Error("That client no longer exists.");
    await audit(u.id, "gmb.client.delete", { id });
  });
  if (r?.ok) redirect("/gmb/audit");
  return r;
}

// ---------- Starting an audit ----------

const yn = (v: string): YesNo => (v === "yes" || v === "no" ? v : "unknown");
function num(v: string, max: number, label: string, decimals = false): number | null {
  if (!v.trim()) return null;
  const n = Number(v.replace(/,/g, ""));
  if (!Number.isFinite(n) || n < 0 || n > max || (!decimals && !Number.isInteger(n))) throw new Error(`${label}: enter a ${decimals ? "number" : "whole number"} from 0 to ${max}.`);
  return n;
}

/** The review details the browser extension read, sent back by the form as JSON (or nothing). */
function parseInsights(raw: string): ProfileEntry["reviewInsights"] {
  if (!raw) return null;
  if (raw.length > 20_000) throw new Error("The review details from the extension are too large. Fetch again.");
  let data: unknown;
  try { data = JSON.parse(raw); } catch { throw new Error("The review details from the extension are damaged. Fetch again."); }
  const r = ReviewInsightsSchema.safeParse(data);
  if (!r.success) throw new Error("The review details from the extension are not valid. Fetch again.");
  return r.data;
}

function parseProfile(f: FormData): ProfileEntry {
  const hasProfile = yn(str(f, "hasProfile"));
  const source = hasProfile !== "yes" ? "none" : str(f, "source") === "maps" ? "maps" : "dashboard";
  const readOn = str(f, "readOn");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(readOn)) throw new Error("Enter the date the profile was read.");
  const rating = num(str(f, "rating"), 5, "Rating", true);
  if (rating !== null && rating < 1) throw new Error("Rating: enter a number from 1.0 to 5.0 (leave it empty when there are no reviews).");
  const stars = ([5, 4, 3, 2, 1] as const).map((s) => num(str(f, `stars${s}`), 1_000_000, `${s}-star reviews`)) as ProfileEntry["stars"];
  const booking = str(f, "bookingLink");
  const text = (k: string, max: number) => {
    const v = str(f, k);
    if (v.length > max) throw new Error(`Keep "${k}" under ${max} characters.`);
    return v;
  };
  return {
    source, hasProfile,
    verified: yn(str(f, "verified")),
    businessName: text("businessName", 200),
    primaryCategory: text("primaryCategory", 120),
    additionalCategories: num(str(f, "additionalCategories"), 20, "Additional categories"),
    description: text("description", 1000),
    phone: text("phone", 40),
    websiteLink: text("websiteLink", 1000),
    address: text("address", 400),
    hoursSet: yn(str(f, "hoursSet")),
    photos: num(str(f, "photos"), 1_000_000, "Photos"),
    rating,
    reviews: num(str(f, "reviews"), 10_000_000, "Reviews"),
    stars,
    reviewsLast30: num(str(f, "reviewsLast30"), 100_000, "New reviews in the last 30 days"),
    unrepliedReviews: num(str(f, "unrepliedReviews"), 10_000_000, "Reviews without a reply"),
    services: num(str(f, "services"), 10_000, "Services"),
    postsLast30: num(str(f, "postsLast30"), 10_000, "Posts in the last 30 days"),
    bookingLink: booking === "na" ? "na" : yn(booking),
    readOn,
    reviewInsights: parseInsights(str(f, "reviewInsights")),
  };
}

export async function startAudit(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool("gmb_audit");
  let auditId: string | null = null;
  const r = await run(async () => {
    const clientId = uuid.parse(str(f, "clientId"));
    const [client] = await db.select().from(t.gmbClients).where(and(eq(t.gmbClients.id, clientId), owned(u, t.gmbClients.createdBy))).limit(1);
    if (!client) throw new Error("That client no longer exists.");
    const profile = parseProfile(f);
    const [done] = await db.select({ id: t.gmbAudits.id }).from(t.gmbAudits)
      .where(and(eq(t.gmbAudits.clientId, clientId), eq(t.gmbAudits.status, "done"))).limit(1);
    const [row] = await db.transaction(async (tx) => {
      const made = await tx.insert(t.gmbAudits).values({
        clientId, kind: done ? "followup" : "first", website: client.website, keywords: client.keywords, profile, createdBy: u.id,
      }).returning({ id: t.gmbAudits.id });
      await takeAuditCredit(tx, { id: made[0].id, business: client.name, ownerId: u.id });
      return made;
    });
    auditId = row.id;
    if (!pendingSteps({ website: client.website, keywords: client.keywords, profile, results: {} }).length) await finishAudit(row.id);
    await audit(u.id, "gmb.audit.start", { id: row.id, clientId });
  });
  if (r?.ok && auditId) redirect(`/gmb/audit/report/${auditId}`);
  return r;
}

// ---------- Running the automatic checks (called one by one from the report page) ----------

export type StepState = { ok: boolean; error?: string; pending: StepName[]; done: boolean };

export async function runAuditStep(auditId: string, step: StepName): Promise<StepState> {
  const u = await requireTool("gmb_audit");
  if (!uuid.safeParse(auditId).success || !STEPS.includes(step)) return { ok: false, error: "Bad request.", pending: [], done: false };
  const row = await loadAudit(auditId, u);
  if (!row) return { ok: false, error: "That audit no longer exists.", pending: [], done: false };
  const { audit: a, client } = row;
  if (a.status === "done") return { ok: true, pending: [], done: true };
  if (pendingSteps(a).includes(step)) await runStep(a, client, step);
  const fresh = await loadAudit(auditId, u);
  const pending = fresh ? pendingSteps(fresh.audit) : [];
  if (!pending.length) await finishAudit(auditId);
  return { ok: true, pending, done: !pending.length };
}

/** Runs one automatic check again (after a website or Google error) and re-scores the audit. */
export async function retryStep(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool("gmb_audit");
  return run(async () => {
    const id = uuid.parse(str(f, "id"));
    const step = z.enum(STEPS as [StepName, ...StepName[]]).parse(str(f, "step"));
    const row = await loadAudit(id, u);
    if (!row) throw new Error("That audit no longer exists.");
    const results = { ...row.audit.results };
    delete results[step];
    // the map steps need the listing's location: run them again too when they failed without it
    if (step === "listing") for (const s of ["rank", "grid"] as const) if (results[s] && !results[s]!.ok) delete results[s];
    if (step === "rank" && results.grid && !results.grid.ok) delete results.grid;
    await db.transaction(async (tx) => {
      await retakeAuditCredit(tx, { id, business: row.client.name, ownerId: row.audit.createdBy });
      await tx.update(t.gmbAudits).set({ results, status: "running", finishedAt: null }).where(eq(t.gmbAudits.id, id));
    });
    return "Running the check again…";
  });
}

// ---------- Issues, sharing ----------

export async function updateIssue(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const me = await requireTool("gmb_audit");
  return run(async () => {
    const id = uuid.parse(str(f, "id"));
    const status = z.enum(["open", "done", "skipped"]).parse(str(f, "status"));
    const assignee = str(f, "assigneeId");
    const note = str(f, "note");
    if (note.length > 2000) throw new Error("Keep the note under 2,000 characters.");
    // only an issue of the user's own client (an admin: any)
    const [before] = await db.select({ assigneeId: t.gmbIssues.assigneeId, checkKey: t.gmbIssues.checkKey, auditId: t.gmbIssues.auditId, client: t.gmbClients.name, owner: t.gmbClients.createdBy })
      .from(t.gmbIssues).innerJoin(t.gmbAudits, eq(t.gmbAudits.id, t.gmbIssues.auditId)).innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbAudits.clientId))
      .where(and(eq(t.gmbIssues.id, id), owned(me, t.gmbClients.createdBy))).limit(1);
    if (!before) throw new Error("That issue no longer exists.");
    let assigneeId: string | null = null;
    if (assignee) {
      const wanted = uuid.parse(assignee);
      // keeping the person already set is always fine; a new one must be able to open this audit
      if (wanted !== before.assigneeId && !(await assignable(me, before.owner)).includes(wanted)) throw new Error("That person cannot open this audit.");
      const [user] = await db.select({ id: t.users.id }).from(t.users).where(and(eq(t.users.id, wanted), eq(t.users.active, true))).limit(1);
      if (!user) throw new Error("That team member is not active.");
      assigneeId = user.id;
    }
    await db.update(t.gmbIssues).set({ status, assigneeId, note, updatedAt: new Date() }).where(eq(t.gmbIssues.id, id));
    if (assigneeId && assigneeId !== before.assigneeId && assigneeId !== me.id) {
      await notify([assigneeId], {
        kind: "gmb_issue", title: `${me.name} assigned you an issue for ${before.client}`,
        body: checkDef(before.checkKey)?.label ?? before.checkKey, href: `/gmb/audit/report/${before.auditId}`,
      });
    }
    return "Saved.";
  });
}

export async function setSharing(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool("gmb_audit");
  return run(async () => {
    const id = uuid.parse(str(f, "id"));
    const on = str(f, "on") === "1";
    // only the audit's owner (or an admin) creates or turns off its client link
    if (!(await canSeeAudit(u, id))) throw new Error("That audit no longer exists.");
    const old = await ownLink("audit", id, u), token = on ? randomToken(24) : null;
    await db.update(t.gmbAudits).set({ shareToken: token }).where(eq(t.gmbAudits.id, id));
    await dropLink(old?.token ?? null);
    if (token) await guardNewLink(token, (await ownLink("audit", id, u))?.ownerId ?? null);
    await audit(u.id, on ? "gmb.audit.share" : "gmb.audit.unshare", { id });
    return on ? "Client link created." : "Client link turned off. The old link no longer opens.";
  });
}

export async function deleteAudit(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool("gmb_audit");
  const id = uuid.parse(str(f, "id"));
  const [row] = await db.select({ clientId: t.gmbAudits.clientId }).from(t.gmbAudits)
    .innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbAudits.clientId))
    .where(and(eq(t.gmbAudits.id, id), owned(u, t.gmbClients.createdBy))).limit(1);
  const r = await run(async () => {
    if (!row) throw new Error("That audit no longer exists.");
    await db.delete(t.gmbAudits).where(eq(t.gmbAudits.id, id));
    await audit(u.id, "gmb.audit.delete", { id });
  });
  if (r?.ok) redirect(row ? `/gmb/audit/${row.clientId}` : "/gmb/audit");
  return r;
}

export type PlaceSearch = { ok: true; items: PlaceDetails[] } | { ok: false; error: string };
export type PlaceLookup = { ok: true; place: PlaceDetails } | { ok: false; error: string };

/** Google listings whose name matches what the teammate typed. */
export async function findBusiness(input: string): Promise<PlaceSearch> {
  await requireTool("gmb_audit");
  try { return { ok: true, items: await searchPlaces(String(input)) }; }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Google search failed." }; }
}

/** The client's Google listing as Google Maps shows it now. */
export async function getBusiness(placeId: string, name: string, address: string): Promise<PlaceLookup> {
  await requireTool("gmb_audit");
  try { return { ok: true, place: await placeDetails(String(placeId), String(name).slice(0, 200), String(address).slice(0, 400)) }; }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Google lookup failed." }; }
}
