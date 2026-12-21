"use server";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { audit, requireTool } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { canSeeTemplate, isUuid, owned } from "@/lib/scope";
import type { ActionResult } from "@/components/forms";

export async function saveTemplate(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  let newId = "";
  const res = await run(async () => {
    const v = z.object({
      name: z.string().min(1, "Give the template a name").max(120),
      subject: z.string().max(300),
      bodyHtml: z.string().max(200_000),
    }).parse({ name: str(f, "name"), subject: str(f, "subject"), bodyHtml: String(f.get("bodyHtml") ?? "") });
    const id = str(f, "id");
    if (id) {
      if (!(await canSeeTemplate(user, id))) throw new Error("Template not found.");
      await db.update(t.templates).set({ ...v, updatedAt: new Date() }).where(eq(t.templates.id, id));
      return "Template saved.";
    }
    const [row] = await db.insert(t.templates).values({ ...v, createdBy: user.id }).returning({ id: t.templates.id });
    newId = row.id;
    await audit(user.id, "template.create", { name: v.name });
  });
  if (res?.ok && newId) redirect(`/templates/${newId}?saved=1`);
  return res;
}

export async function deleteTemplate(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  const res = await run(async () => {
    const id = str(f, "id");
    if (!(await canSeeTemplate(user, id))) throw new Error("Template not found.");
    await db.delete(t.templates).where(eq(t.templates.id, id));
    await audit(user.id, "template.delete", { id: str(f, "id") });
  });
  if (res?.ok) redirect("/templates");
  return res;
}

export async function duplicateTemplate(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  let newId = "";
  const res = await run(async () => {
    const id = str(f, "id");
    const src = isUuid(id) ? await db.query.templates.findFirst({ where: and(eq(t.templates.id, id), owned(user, t.templates.createdBy)) }) : undefined;
    if (!src) throw new Error("Template not found.");
    const [row] = await db.insert(t.templates).values({ name: `${src.name} (copy)`, subject: src.subject, bodyHtml: src.bodyHtml, createdBy: user.id }).returning({ id: t.templates.id });
    newId = row.id;
  });
  if (res?.ok) redirect(`/templates/${newId}`);
  return res;
}
