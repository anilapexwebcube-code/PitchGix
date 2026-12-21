// Used by the web app and by the sending engine (worker / cron), so no "server-only" import.
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, t, type Executor } from "@/db";
import type { DealStage } from "@/db/schema";
import { OPEN_STAGES, stageInfo } from "./deal-stages";
import { formatMoney, type Price } from "./price";

export type Deal = typeof t.deals.$inferSelect;

export const logDeal = (dealId: string, userId: string | null, kind: (typeof t.dealActivity.$inferInsert)["kind"], text: string, x: Executor = db) =>
  x.insert(t.dealActivity).values({ dealId, userId, kind, text: text.slice(0, 1000) });

/** The contact's newest deal that is still in progress, of `ownerId` when given (deals are private to their owner). */
export async function openDealFor(contactId: string, ownerId?: string | null, x: Executor = db): Promise<Deal | undefined> {
  return x.query.deals.findFirst({
    where: and(eq(t.deals.contactId, contactId), inArray(t.deals.stage, OPEN_STAGES), ownerId ? eq(t.deals.ownerId, ownerId) : undefined),
    orderBy: desc(t.deals.createdAt),
  });
}

const EARLY: DealStage[] = ["contacted", "replied"];

/**
 * Called when a real reply arrives: opens a deal for the contact (stage "Replied") if there is none,
 * and when the reply names a price and the deal has none yet, records it as the quoted price ("Price received").
 * The deal belongs to the contact's owner (contacts are private to the user who has them).
 */
export async function dealFromReply(o: { contactId: string; campaignId: string | null; price: Price | null; subject: string }, x: Executor = db): Promise<void> {
  const c = await x.query.contacts.findFirst({ where: eq(t.contacts.id, o.contactId) });
  if (!c) return;
  let deal = await openDealFor(o.contactId, c.createdBy, x);
  if (!deal) {
    // link the campaign only when it is the same user's
    const campaign = o.campaignId && c.createdBy
      ? await x.query.campaigns.findFirst({ columns: { id: true }, where: and(eq(t.campaigns.id, o.campaignId), eq(t.campaigns.ownerId, c.createdBy)) })
      : undefined;
    const website = c.domain || c.website || c.email.split("@")[1] || c.email;
    [deal] = await x.insert(t.deals).values({ contactId: c.id, campaignId: campaign?.id ?? null, website, stage: "replied", ownerId: c.createdBy }).returning();
    await logDeal(deal.id, null, "created", `Deal opened: ${c.email} replied ("${o.subject.slice(0, 120)}")`, x);
  } else if (deal.stage === "contacted") {
    await x.update(t.deals).set({ stage: "replied", stageChangedAt: new Date(), updatedAt: new Date() }).where(eq(t.deals.id, deal.id));
    await logDeal(deal.id, null, "stage", "Contacted → Replied (reply received)", x);
    deal = { ...deal, stage: "replied" };
  } else {
    await logDeal(deal.id, null, "reply", `New reply: "${o.subject.slice(0, 120)}"`, x);
  }
  if (o.price && deal.quotedPrice === null && EARLY.includes(deal.stage)) {
    await x.update(t.deals).set({
      quotedPrice: String(o.price.amount), currency: o.price.currency, stage: "price_received", stageChangedAt: new Date(), updatedAt: new Date(),
    }).where(eq(t.deals.id, deal.id));
    await logDeal(deal.id, null, "price", `Price found in reply: ${o.price.text} → quoted ${formatMoney(o.price.amount, o.price.currency)}; ${stageInfo(deal.stage).label} → Price received`, x);
  }
}
