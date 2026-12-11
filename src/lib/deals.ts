// Used by the web app and by the sending engine (worker / cron), so no "server-only" import.
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, t } from "@/db";
import type { DealStage } from "@/db/schema";
import { OPEN_STAGES, stageInfo } from "./deal-stages";
import { formatMoney, type Price } from "./price";

export type Deal = typeof t.deals.$inferSelect;

export const logDeal = (dealId: string, userId: string | null, kind: (typeof t.dealActivity.$inferInsert)["kind"], text: string) =>
  db.insert(t.dealActivity).values({ dealId, userId, kind, text: text.slice(0, 1000) });

/** The contact's newest deal that is still in progress. */
export async function openDealFor(contactId: string): Promise<Deal | undefined> {
  return db.query.deals.findFirst({
    where: and(eq(t.deals.contactId, contactId), inArray(t.deals.stage, OPEN_STAGES)),
    orderBy: desc(t.deals.createdAt),
  });
}

const EARLY: DealStage[] = ["contacted", "replied"];

/**
 * Called when a real reply arrives: opens a deal for the contact (stage "Replied") if there is none,
 * and when the reply names a price and the deal has none yet, records it as the quoted price ("Price received").
 */
export async function dealFromReply(o: { contactId: string; campaignId: string | null; price: Price | null; subject: string }): Promise<void> {
  let deal = await openDealFor(o.contactId);
  if (!deal) {
    const c = await db.query.contacts.findFirst({ where: eq(t.contacts.id, o.contactId) });
    if (!c) return;
    const website = c.domain || c.website || c.email.split("@")[1] || c.email;
    [deal] = await db.insert(t.deals).values({ contactId: c.id, campaignId: o.campaignId, website, stage: "replied" }).returning();
    await logDeal(deal.id, null, "created", `Deal opened: ${c.email} replied ("${o.subject.slice(0, 120)}")`);
  } else if (deal.stage === "contacted") {
    await db.update(t.deals).set({ stage: "replied", stageChangedAt: new Date(), updatedAt: new Date() }).where(eq(t.deals.id, deal.id));
    await logDeal(deal.id, null, "stage", "Contacted → Replied (reply received)");
    deal = { ...deal, stage: "replied" };
  } else {
    await logDeal(deal.id, null, "reply", `New reply: "${o.subject.slice(0, 120)}"`);
  }
  if (o.price && deal.quotedPrice === null && EARLY.includes(deal.stage)) {
    await db.update(t.deals).set({
      quotedPrice: String(o.price.amount), currency: o.price.currency, stage: "price_received", stageChangedAt: new Date(), updatedAt: new Date(),
    }).where(eq(t.deals.id, deal.id));
    await logDeal(deal.id, null, "price", `Price found in reply: ${o.price.text} → quoted ${formatMoney(o.price.amount, o.price.currency)}; ${stageInfo(deal.stage).label} → Price received`);
  }
}
