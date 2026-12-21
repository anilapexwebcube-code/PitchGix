"use server";
// Reply Desk AI actions, called from the conversation page.
import { unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { audit, requireTool } from "@/lib/auth";
import { canSeeContact } from "@/lib/scope";
import { aiEnabled } from "@/lib/ai";
import { analyzeConversation, draftReply, saveAsReusable, type DraftResult } from "@/lib/ai-replies";
import type { ReplyAnalysis } from "@/db/schema";

type Res<T> = { ok: true; data: T } | { ok: false; error: string };
const UUID = /^[0-9a-f-]{36}$/i;

async function guard<T>(fn: () => Promise<T>): Promise<Res<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    unstable_rethrow(e);
    const msg = e instanceof Error ? e.message : "";
    // database errors can carry SQL: keep them in the log
    if (!msg || /failed query|relation|column|syntax/i.test(msg)) {
      console.error("[ai]", e);
      return { ok: false, error: "Something went wrong on the server. Try again." };
    }
    return { ok: false, error: msg };
  }
}

export async function aiAnalyze(contactId: string): Promise<Res<ReplyAnalysis>> {
  const user = await requireTool("outreach");
  return guard(async () => {
    if (!UUID.test(contactId) || !(await canSeeContact(user, contactId))) throw new Error("Contact not found.");
    const r = await analyzeConversation(contactId, user);
    revalidatePath("/inbox");
    return r;
  });
}

export async function aiDraft(contactId: string, senderName: string, instruction: string, suggested: string[]): Promise<Res<DraftResult>> {
  const user = await requireTool("outreach");
  return guard(async () => {
    if (!UUID.test(contactId) || !(await canSeeContact(user, contactId))) throw new Error("Contact not found.");
    const ids = (Array.isArray(suggested) ? suggested : []).filter((s) => typeof s === "string" && UUID.test(s)).slice(0, 3);
    return draftReply(contactId, user, String(senderName || "").slice(0, 100), String(instruction || "").slice(0, 500), ids);
  });
}

/** Saves a reply that was just sent as a personal saved reply (AI swaps client details for variables when AI is on). */
export async function saveSentAsReply(contactId: string, text: string): Promise<Res<{ id: string; ai: boolean }>> {
  const user = await requireTool("outreach");
  return guard(async () => {
    if (!UUID.test(contactId) || !(await canSeeContact(user, contactId))) throw new Error("Contact not found.");
    const body = String(text || "").trim();
    if (!body) throw new Error("Nothing to save.");
    const ai = await aiEnabled();
    const id = ai ? await saveAsReusable(contactId, user, body) : await saveAsReusable(contactId, user, body, false);
    await audit(user.id, "saved_reply.from_inbox", { id, ai });
    revalidatePath("/reply-desk");
    return { id, ai };
  });
}
