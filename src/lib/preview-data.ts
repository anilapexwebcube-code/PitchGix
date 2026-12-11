// Server helpers that build the variable list and preview samples for the email editors.
import "server-only";
import { desc, inArray, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { BUILTIN_VARIABLES, normKey, variableValues, type TemplateSender } from "./template";
import type { PreviewSample } from "@/components/email-preview";

/** Built-in variables plus every custom field key found on contacts. */
export async function editorVariables() {
  const r = await db.execute<{ k: string }>(sql`SELECT DISTINCT jsonb_object_keys(custom) AS k FROM contacts LIMIT 200`);
  const custom = [...new Set(r.rows.map((x) => normKey(x.k)).filter(Boolean))]
    .filter((k) => !BUILTIN_VARIABLES.some((b) => b.key === k)).sort();
  return [...BUILTIN_VARIABLES.map(({ key, label }) => ({ key, label })), ...custom.map((k) => ({ key: k, label: `Custom: ${k}` }))];
}

/** "Sample data" plus up to `limit` real contacts (the given ids first, else the newest). */
export async function previewSamples(sender: TemplateSender, opts: { contactIds?: string[]; limit?: number; seeds?: Record<string, string> } = {}): Promise<PreviewSample[]> {
  const sample: PreviewSample = {
    label: "Sample data",
    values: { ...Object.fromEntries(BUILTIN_VARIABLES.map((v) => [v.key, v.sample])), ...(sender.name ? { sender_name: sender.name, sender_first_name: sender.name.split(/\s+/)[0] } : {}), ...(sender.email ? { sender_email: sender.email } : {}) },
    seed: "sample",
  };
  const limit = opts.limit ?? 10;
  const rows = opts.contactIds?.length
    ? await db.select().from(t.contacts).where(inArray(t.contacts.id, opts.contactIds.slice(0, limit)))
    : await db.select().from(t.contacts).orderBy(desc(t.contacts.createdAt)).limit(limit);
  return [sample, ...rows.map((c) => ({ label: c.email, values: variableValues(c, sender), seed: opts.seeds?.[c.id] ?? c.id }))];
}
