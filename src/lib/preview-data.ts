// Server helpers that build the variable list and preview samples for the email editors.
import "server-only";
import { and, desc, inArray, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { isAdmin, owned, type Viewer } from "./scope";
import { BUILTIN_VARIABLES, normKey, variableValues, type TemplateSender } from "./template";
import type { PreviewSample } from "@/components/email-preview";

/** Built-in variables plus every custom field key found on the viewer's contacts (an admin: everyone's). */
export async function editorVariables(viewer: Viewer) {
  const mine = isAdmin(viewer) ? sql`` : sql`WHERE created_by = ${viewer.id}`;
  const r = await db.execute<{ k: string }>(sql`SELECT DISTINCT jsonb_object_keys(custom) AS k FROM contacts ${mine} LIMIT 200`);
  const custom = [...new Set(r.rows.map((x) => normKey(x.k)).filter(Boolean))]
    .filter((k) => !BUILTIN_VARIABLES.some((b) => b.key === k)).sort();
  return [...BUILTIN_VARIABLES.map(({ key, label }) => ({ key, label })), ...custom.map((k) => ({ key: k, label: `Custom: ${k}` }))];
}

/** "Sample data" plus up to `limit` of the viewer's real contacts (the given ids first, else the newest). */
export async function previewSamples(viewer: Viewer, sender: TemplateSender, opts: { contactIds?: string[]; limit?: number; seeds?: Record<string, string> } = {}): Promise<PreviewSample[]> {
  const sample: PreviewSample = {
    label: "Sample data",
    values: { ...Object.fromEntries(BUILTIN_VARIABLES.map((v) => [v.key, v.sample])), ...(sender.name ? { sender_name: sender.name, sender_first_name: sender.name.split(/\s+/)[0] } : {}), ...(sender.email ? { sender_email: sender.email } : {}) },
    seed: "sample",
  };
  const limit = opts.limit ?? 10;
  const rows = opts.contactIds?.length
    ? await db.select().from(t.contacts).where(and(inArray(t.contacts.id, opts.contactIds.slice(0, limit)), owned(viewer, t.contacts.createdBy)))
    : await db.select().from(t.contacts).where(owned(viewer, t.contacts.createdBy)).orderBy(desc(t.contacts.createdAt)).limit(limit);
  return [sample, ...rows.map((c) => ({ label: c.email, values: variableValues(c, sender), seed: opts.seeds?.[c.id] ?? c.id }))];
}
