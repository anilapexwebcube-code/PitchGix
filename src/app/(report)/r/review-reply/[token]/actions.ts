"use server";
// Posting from the approval email's page. The signed link is the permission: it names one waiting reply, runs out
// after 7 days, and works once (the reply is claimed before it is posted).
import { headers } from "next/headers";
import { audit } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { sha256 } from "@/lib/crypto";
import { approveDraft, readApproval } from "@/lib/gmb/reviews/work";

export async function postApproved(token: string, text: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    if (typeof token !== "string" || typeof text !== "string") return { ok: false, error: "Open the link from the email again." };
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
    if (!(await consumeRateLimit(`review-approval:${sha256(ip)}`, { max: 30, windowMin: 10, lockMin: 10 }))) return { ok: false, error: "Too many tries from this network. Wait ten minutes." };
    const a = await readApproval(token);
    if (!a) return { ok: false, error: "This link has run out. Post the reply from PitchGix instead." };
    const r = await approveDraft(a.draft.id, text.slice(0, 8000));
    await audit(a.ownerId, "reviews.reply", { business: r.clientId, review: r.reviewId, by: "email" });
    return { ok: true };
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m && m.length < 300 && !/sql|relation|constraint|failed query|ECONN/i.test(m)) return { ok: false, error: m };
    console.error("[reviews] approval", e);
    return { ok: false, error: "That did not work. Try again." };
  }
}
