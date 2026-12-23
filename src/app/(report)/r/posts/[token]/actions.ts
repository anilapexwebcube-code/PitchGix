"use server";
// The client's answers on the approval page. No sign-in: the long random address is the key.
import { clientIp } from "@/lib/auth";
import { sha256 } from "@/lib/crypto";
import { consumeRateLimit } from "@/lib/rate-limit";
import { answerPosts, readApproval } from "@/lib/gmb/posts/approval";
import type { ApprovalPost } from "@/lib/gmb/posts/types";

type Out = Promise<{ ok: true; posts: ApprovalPost[] } | { ok: false; error: string }>;

export async function answerAction(token: string, ids: string[] | "all", yes: boolean, reason: string): Out {
  try {
    const v = typeof token === "string" ? await readApproval(token) : null;
    if (!v || v === "gone") return { ok: false, error: "This link has ended. Ask for a new one." };
    const why = typeof reason === "string" ? reason.replace(/\s+/g, " ").trim() : "";
    if (!yes && why.length < 3) return { ok: false, error: "Write in a few words what should change." };
    if (!(await consumeRateLimit(`post-approval:${sha256(`${(await clientIp()) ?? "unknown"}:${v.approval.id}`)}`, { max: 200, windowMin: 60, lockMin: 15 }))) return { ok: false, error: "Too many answers at once. Wait a few minutes." };
    const list = ids === "all" ? v.posts.filter((p) => p.state === "waiting").map((p) => p.id) : Array.isArray(ids) ? ids.map(String).slice(0, 100) : [];
    if (ids === "all" && !yes) return { ok: false, error: "Send posts back one at a time." };
    const done = await answerPosts(v, list, yes === true, why), now = await readApproval(token);
    if (!now || now === "gone") return { ok: false, error: "This link has ended. Ask for a new one." };
    if (!done) return { ok: false, error: "This post can no longer be changed. Its time has passed." };
    return { ok: true, posts: now.posts };
  } catch (e) { console.error("[posts] approval", e); return { ok: false, error: "That did not work. Try again." }; }
}
