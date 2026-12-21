"use server";
import { redirect } from "next/navigation";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { audit, requireTool, type CurrentUser } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { canEditReply, listedFor, visibleTo } from "@/lib/reply-desk";
import { owned } from "@/lib/scope";
import { normShortcut } from "@/lib/saved-replies";
import type { ActionResult } from "@/components/forms";

const isId = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

/** The saved reply if this user may see it (team replies and their own personal ones; an admin: any). */
async function visible(user: CurrentUser, id: string) {
  if (!isId(id)) throw new Error("Saved reply not found.");
  const row = await db.query.savedReplies.findFirst({ where: and(eq(t.savedReplies.id, id), listedFor(user)) });
  if (!row) throw new Error("Saved reply not found.");
  return row;
}

/** The saved reply if this user may change or delete it: only its creator or an admin, team replies included. */
async function editable(user: CurrentUser, id: string) {
  const row = await visible(user, id);
  if (!canEditReply(user, row)) throw new Error("Only the person who created this reply, or an admin, can change it. Duplicate it to make your own copy.");
  return row;
}

export async function saveSavedReply(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  let newId = "";
  const res = await run(async () => {
    const v = z.object({
      title: z.string().min(1, "Give the reply a title").max(120),
      category: z.string().max(60),
      shortcut: z.string().max(30),
      visibility: z.enum(["team", "personal"]),
      body: z.string().min(1, "Write the reply text").max(20_000),
    }).parse({
      title: str(f, "title"), category: str(f, "category"), shortcut: normShortcut(str(f, "shortcut")),
      visibility: str(f, "visibility") || "team", body: String(f.get("body") ?? "").replace(/\r\n/g, "\n").trim(),
    });
    const id = str(f, "id");
    if (v.shortcut) {
      const clash = await db.query.savedReplies.findFirst({
        where: and(eq(t.savedReplies.shortcut, v.shortcut), visibleTo(user.id), id && isId(id) ? ne(t.savedReplies.id, id) : undefined),
      });
      if (clash) throw new Error(`The shortcut /${v.shortcut} is already used by "${clash.title}".`);
    }
    if (id) {
      const row = await editable(user, id);
      // an admin editing someone's reply keeps its visibility: only its creator can change who sees it
      const visibility = row.createdBy === user.id ? v.visibility : row.visibility;
      await db.update(t.savedReplies).set({ ...v, visibility, updatedBy: user.id, updatedAt: new Date() }).where(eq(t.savedReplies.id, id));
      return "Saved reply updated.";
    }
    const [row] = await db.insert(t.savedReplies).values({ ...v, createdBy: user.id, updatedBy: user.id }).returning({ id: t.savedReplies.id });
    newId = row.id;
    await audit(user.id, "saved_reply.create", { title: v.title, visibility: v.visibility });
  });
  if (res?.ok && newId) redirect(`/reply-desk/${newId}?saved=1`);
  return res;
}

export async function deleteSavedReply(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  const res = await run(async () => {
    const row = await editable(user, str(f, "id"));
    await db.delete(t.savedReplies).where(eq(t.savedReplies.id, row.id));
    await audit(user.id, "saved_reply.delete", { title: row.title });
  });
  if (res?.ok) redirect("/reply-desk");
  return res;
}

export async function duplicateSavedReply(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  let newId = "";
  const res = await run(async () => {
    // anyone who may use a reply may copy it; the copy is theirs
    const src = await visible(user, str(f, "id"));
    const [row] = await db.insert(t.savedReplies).values({
      title: `${src.title} (copy)`, category: src.category, body: src.body, visibility: src.visibility, createdBy: user.id, updatedBy: user.id,
    }).returning({ id: t.savedReplies.id });
    newId = row.id;
  });
  if (res?.ok) redirect(`/reply-desk/${newId}`);
  return res;
}

export async function saveFact(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const v = z.object({
      topic: z.string().min(1, "Give the fact a topic").max(80),
      content: z.string().min(1, "Write the fact").max(5_000),
    }).parse({ topic: str(f, "topic"), content: String(f.get("content") ?? "").replace(/\r\n/g, "\n").trim() });
    const id = str(f, "id");
    if (id) {
      if (!isId(id)) throw new Error("Fact not found.");
      const done = await db.update(t.knowledgeFacts).set({ ...v, updatedBy: user.id, updatedAt: new Date() })
        .where(and(eq(t.knowledgeFacts.id, id), owned(user, t.knowledgeFacts.createdBy))).returning({ id: t.knowledgeFacts.id });
      if (!done.length) throw new Error("Fact not found.");
      await audit(user.id, "knowledge.update", { topic: v.topic });
      return "Fact updated.";
    }
    await db.insert(t.knowledgeFacts).values({ ...v, createdBy: user.id, updatedBy: user.id });
    await audit(user.id, "knowledge.create", { topic: v.topic });
    return "Fact added.";
  });
}

export async function deleteFact(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const id = str(f, "id");
    if (!isId(id)) throw new Error("Fact not found.");
    const [row] = await db.delete(t.knowledgeFacts)
      .where(and(eq(t.knowledgeFacts.id, id), owned(user, t.knowledgeFacts.createdBy))).returning({ topic: t.knowledgeFacts.topic });
    if (!row) throw new Error("Fact not found.");
    await audit(user.id, "knowledge.delete", { topic: row.topic });
    return "Fact deleted.";
  });
}
