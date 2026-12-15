"use server";
// Ask box: find the best answer for a client message from any channel.
import { unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { audit, requireTool } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { answerQuery, saveAsReusable } from "@/lib/ai-replies";
import { recordReplyUses } from "@/lib/reply-desk";
import type { AskResult } from "@/db/schema";

type Res<T> = { ok: true; data: T } | { ok: false; error: string };
async function guard<T>(fn: () => Promise<T>): Promise<Res<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    unstable_rethrow(e);
    const msg = e instanceof Error ? e.message : "";
    if (!msg || e instanceof z.ZodError || /failed query|relation|column|syntax/i.test(msg)) {
      console.error("[ask]", e);
      return { ok: false, error: e instanceof z.ZodError ? "Check the fields and try again." : "Something went wrong on the server. Try again." };
    }
    return { ok: false, error: msg };
  }
}

const AskInput = z.object({
  message: z.string().max(20_000),
  channel: z.enum(["whatsapp", "linkedin", "email", "other"]),
  clientName: z.string().max(100),
  instruction: z.string().max(500),
});

export async function askQuestion(input: z.infer<typeof AskInput>): Promise<Res<{ id: string; answer: string; result: AskResult }>> {
  const user = await requireTool("outreach");
  return guard(async () => {
    const i = AskInput.parse(input);
    const r = await answerQuery({ ...i, userId: user.id, source: "app", senderName: user.name, useAi: await aiEnabled() });
    revalidatePath("/reply-desk/ask");
    return r;
  });
}

export async function rateAnswer(id: string, helpful: boolean): Promise<Res<null>> {
  const user = await requireTool("outreach");
  return guard(async () => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Not found.");
    await db.update(t.deskQueries).set({ helpful: !!helpful }).where(and(eq(t.deskQueries.id, id), eq(t.deskQueries.userId, user.id)));
    return null;
  });
}

/** A saved reply copied from the Ask box counts as a use (no contact, so no result tracking). */
export async function countCopy(replyId: string): Promise<void> {
  const user = await requireTool("outreach");
  try { await recordReplyUses(user.id, null, String(replyId)); } catch (e) { console.error("[ask] could not count copy", e); }
}

export async function saveAnswer(text: string): Promise<Res<{ id: string }>> {
  const user = await requireTool("outreach");
  return guard(async () => {
    const body = String(text || "").trim().slice(0, 20_000);
    if (!body) throw new Error("Nothing to save.");
    const id = await saveAsReusable(null, user.id, body, await aiEnabled());
    await audit(user.id, "saved_reply.from_ask", { id });
    revalidatePath("/reply-desk");
    return { id };
  });
}
