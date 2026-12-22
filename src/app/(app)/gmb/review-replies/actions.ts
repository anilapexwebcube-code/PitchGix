"use server";
// AI review replies, for a business whose Google profile is connected (Business accounts): read its reviews
// from Google, and post a reply only after the user pressed Post on the text they read.
import { unstable_rethrow } from "next/navigation";
import { audit, requireTool } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { isUuid } from "@/lib/scope";
import { gbpEnabled } from "@/lib/gmb/gbp-api";
import { linkedProfile, postReply, profileReviews } from "@/lib/gmb/gbp";
import type { FoundReviews } from "@/components/gmb/review-finder";

function plain(e: unknown): string {
  unstable_rethrow(e);
  const m = e instanceof Error ? e.message : "";
  if (m && m.length < 300 && !/sql|relation|column|constraint|violates|ECONN|duplicate key/i.test(m)) return m;
  console.error("[review replies]", e);
  return "That did not work. Try again.";
}

async function profileFor(businessId: string) {
  const u = await requireTool("gmb_review_reply");
  if (!gbpEnabled()) throw new Error("Google has not switched on Business Profile access for PitchGix yet.");
  const p = isUuid(businessId) ? await linkedProfile(u, businessId) : null;
  if (!p) throw new Error("That business has no connected Google profile any more. Reload the page.");
  return { u, p };
}

const dayText = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(d);
};

export async function profileReviewsAction(businessId: string): Promise<{ ok: true; found: FoundReviews } | { ok: false; error: string }> {
  try {
    const { u, p } = await profileFor(businessId);
    if (!(await consumeRateLimit(`gbp-read:${u.id}`, { max: 20, windowMin: 1, lockMin: 1 }))) throw new Error("That is a lot of reading in one minute. Wait a moment, then try again.");
    const r = await profileReviews(p);
    return {
      ok: true,
      found: {
        via: "profile",
        place: { placeId: "", name: p.title, address: "", category: "", rating: r.average, reviewCount: r.total, mapsUrl: "", status: "unknown" },
        reviews: r.reviews.map((x) => ({
          id: x.name, author: x.author, authorUrl: "", rating: x.stars || null, text: x.text, language: "",
          relativeTime: dayText(x.at), publishTime: x.at, googleMapsUrl: "",
          ...(x.reply ? { ownerReply: x.reply.text } : {}),
        })),
      },
    };
  } catch (e) {
    return { ok: false, error: plain(e) };
  }
}

export async function postReplyAction(businessId: string, reviewName: string, text: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { u, p } = await profileFor(businessId);
    if (typeof reviewName !== "string" || typeof text !== "string") throw new Error("That review could not be found.");
    if (!(await consumeRateLimit(`gbp-reply:${u.id}`, { max: 30, windowMin: 10, lockMin: 10 }))) throw new Error("That is a lot of replies in a few minutes. Wait a little, then post again.");
    await postReply(p, reviewName, text);
    await audit(u.id, "gbp.review_reply", { business: businessId, review: reviewName.split("/").pop() });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: plain(e) };
  }
}
