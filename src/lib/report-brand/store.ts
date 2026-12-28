// Where report branding is kept: rows in `settings` per person: brand:user:<id>, brand:logo:<id>, brand:offer:<id> and
// brand:use:<id>. The report domain has a row of its own (src/lib/share-links/domain.ts).
import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { redrawLogo } from "@/lib/look/logo";
import { isHex } from "@/lib/look/theme";
import { getSettings } from "@/lib/settings";
import {
  NAME_MAX, NO_BRAND, NO_OFFER, NO_USE, OFFER_MAX, OFFER_REPORTS, cleanBooking, cleanName, cleanWebsite, readBrand, readOffer, readUse,
  type Brand, type BrandLogo, type BrandUse, type Offer, type ReportBy,
} from "./rules";

const brandKey = (userId: string) => `brand:user:${userId}`, logoKey = (userId: string) => `brand:logo:${userId}`;
const offerKey = (userId: string) => `brand:offer:${userId}`, brandUseKey = (userId: string) => `brand:use:${userId}`;

/** One line of text, at most `max` characters. */
const line = (what: string, max: number) => z.string().max(1000).transform(cleanName).pipe(z.string().max(max, `Keep the ${what} under ${max} characters.`));

export const brandSchema = z.strictObject({
  name: line("name", NAME_MAX),
  website: z.string().max(500).transform((s, ctx) => {
    const url = cleanWebsite(s);
    if (url === null) { ctx.addIssue({ code: "custom", message: "Type a web address like agency.com." }); return z.NEVER; }
    return url;
  }),
  accent: z.string().max(7).refine((s) => s === "" || isHex(s), "Type a colour like #1a73e8.").transform((s) => s.toLowerCase()),
  hide: z.boolean(),
});

export const offerSchema = z.strictObject({
  service: line("service name", OFFER_MAX.service), price: line("price", OFFER_MAX.price),
  button: line("button label", OFFER_MAX.button), contact: line("contact line", OFFER_MAX.contact),
  includes: z.array(z.string().max(1000)).max(200).transform((a) => a.map(cleanName).filter(Boolean))
    .pipe(z.array(z.string().max(OFFER_MAX.line, `Keep each line under ${OFFER_MAX.line} characters.`)).max(OFFER_MAX.lines, `Keep it to ${OFFER_MAX.lines} lines.`)),
  url: z.string().max(500).transform((s, ctx) => {
    const url = cleanBooking(s);
    if (url === null) { ctx.addIssue({ code: "custom", message: "Type a booking link like calendly.com/you/intro, or an email address." }); return z.NEVER; }
    return url;
  }),
  on: z.array(z.enum(OFFER_REPORTS.map((r) => r.key))).max(OFFER_REPORTS.length),
}).refine((o) => o.service || !(o.price || o.includes.length || o.url || o.button || o.contact), "Give the service a name. Without one the offer is not shown.");

const savedLogo = z.object({ png: z.string().startsWith("iVBOR").regex(/^[A-Za-z0-9+/=]+$/), width: z.number().int().positive(), height: z.number().int().positive() });
const readLogo = (saved: unknown): BrandLogo | null => {
  const p = savedLogo.safeParse(saved);
  return p.success ? { src: `data:image/png;base64,${p.data.png}`, width: p.data.width, height: p.data.height } : null;
};

export async function brandOf(userId: string): Promise<{ brand: Brand; logo: BrandLogo | null; offer: Offer }> {
  const rows = await db.select({ key: t.settings.key, v: t.settings.value }).from(t.settings).where(inArray(t.settings.key, [brandKey(userId), logoKey(userId), offerKey(userId)]));
  const of = (k: string) => rows.find((r) => r.key === k)?.v;
  return { brand: readBrand(of(brandKey(userId))), logo: readLogo(of(logoKey(userId))), offer: readOffer(of(offerKey(userId))) };
}

const one = async (key: string) => (await db.select({ v: t.settings.value }).from(t.settings).where(eq(t.settings.key, key)))[0]?.v;
/** Without the logo and offer: for the title of a page and the From name of an email. */
export const brandTextOf = async (userId: string): Promise<Brand> => readBrand(await one(brandKey(userId)));
export const brandUseOf = async (userId: string): Promise<BrandUse> => readUse(await one(brandUseKey(userId)));

/**
 * Who a report is from: the person it belongs to, else the workspace. Read when a report is opened or
 * downloaded, so a change also shows on reports sent before. A report never fails over its branding.
 */
export async function reportBy(ownerId: string | null): Promise<ReportBy> {
  const none = { brand: NO_BRAND, logo: null, offer: NO_OFFER };
  const [s, { brand, logo, offer }] = await Promise.all([
    getSettings(),
    ownerId ? brandOf(ownerId).catch((e) => { console.error("[report brand] not read", e); return none; }) : none,
  ]);
  return {
    ...brand, name: brand.name || (brand.hide ? "" : s.companyName || s.appName), agency: brand.name, logo,
    // a website alone has no name to stand beside when the workspace's is hidden, but its address still shows
    own: !!(brand.name || brand.website || logo), offer: offer.service ? offer : null,
  };
}
/** Campaign link reports: the campaign owner's branding once they turned that on, else the workspace's name. */
export const campaignBy = async (ownerId: string | null): Promise<ReportBy> => reportBy(ownerId && (await brandUseOf(ownerId)).campaigns ? ownerId : null);

const put = (key: string, value: object) =>
  db.insert(t.settings).values({ key, value }).onConflictDoUpdate({ target: t.settings.key, set: { value, updatedAt: new Date() } });
const drop = (...keys: string[]) => db.delete(t.settings).where(inArray(t.settings.key, keys));

export async function saveBrand(userId: string, b: Brand) {
  if (b.name || b.website || b.accent || b.hide) await put(brandKey(userId), b);
  else await drop(brandKey(userId));
}
export async function saveOffer(userId: string, o: Offer) {
  if (o.service) await put(offerKey(userId), o);
  else await drop(offerKey(userId));
}
/** Drawn again as a PNG that fits the head of a report; nothing of the file itself is kept. */
export async function saveBrandLogo(userId: string, file: Buffer) {
  const { data, info } = await redrawLogo(file, 480, 160);
  await put(logoKey(userId), { png: data.toString("base64"), width: info.width, height: info.height });
}
export const removeBrandLogo = (userId: string) => drop(logoKey(userId));
/** Name, website, colour, logo, offer. The report domain, link passwords and email address stay. */
export const resetBrand = (userId: string) => drop(brandKey(userId), logoKey(userId), offerKey(userId));

/** Changes part of where the branding goes. The database puts the part in, so two switches pressed at once both count. */
export async function saveUse(userId: string, part: Partial<BrandUse>) {
  await db.insert(t.settings).values({ key: brandUseKey(userId), value: { ...NO_USE, ...part } })
    .onConflictDoUpdate({ target: t.settings.key, set: { value: sql`${t.settings.value} || ${JSON.stringify(part)}::jsonb`, updatedAt: new Date() } });
}

/** The mailbox emails to clients go out from, when the person set one and it is still theirs and working. */
export async function clientSender(userId: string): Promise<{ mailboxId: string; name: string } | null> {
  const { send } = await brandUseOf(userId);
  if (!send.on) return null;
  const [mb] = await db.select({ id: t.mailboxes.id }).from(t.mailboxes).where(and(eq(t.mailboxes.id, send.mailboxId), eq(t.mailboxes.ownerId, userId)));
  return mb ? { mailboxId: mb.id, name: send.name || (await brandTextOf(userId)).name } : null;
}
/** A person's mailboxes for an email to a client, the one set under Report branding first. */
export async function clientBoxes(userId: string): Promise<{ id: string; email: string; status: string }[]> {
  const [boxes, s] = await Promise.all([
    db.select({ id: t.mailboxes.id, email: t.mailboxes.email, status: t.mailboxes.status }).from(t.mailboxes).where(eq(t.mailboxes.ownerId, userId)).orderBy(asc(t.mailboxes.email)),
    clientSender(userId).catch(() => null),
  ]);
  return boxes.sort((a, b) => Number(b.id === s?.mailboxId) - Number(a.id === s?.mailboxId));
}
/** The From name of an email to a client: the one set under Report branding for that mailbox, else `usual`. */
export async function fromNameFor(userId: string, mailboxId: string, usual: string): Promise<string> {
  const s = await clientSender(userId).catch(() => null);
  return (s?.mailboxId === mailboxId && s.name) || usual;
}
