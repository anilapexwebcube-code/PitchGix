// What the browser sends for a new ticket, checked again on the server.
import { z } from "zod";
import { SAFE_ADDRESS, trimmed, wordsOf, type RichDoc } from "@/components/support/rich-text";
import { BODY_MAX, ISSUE_TYPES, MAX_FILES, PRIORITIES, SUBJECT_MAX } from "./tickets";

/** What may be inside what. Everything the description editor can write, and nothing else. */
const BLOCKS = ["paragraph", "bulletList", "orderedList"];
const INSIDE: Record<string, string[]> = { doc: BLOCKS, paragraph: ["text", "hardBreak"], bulletList: ["listItem"], orderedList: ["listItem"], listItem: BLOCKS };
const MAX_DEPTH = 100, MAX_NODES = 20_000;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** PostgreSQL cannot hold a NUL. */
const clean = (s: string) => s.replaceAll("\u0000", "");

function marksOf(raw: unknown): NonNullable<RichDoc["marks"]> {
  return (Array.isArray(raw) ? raw : []).filter(isObject).flatMap((m) => {
    if (m.type === "bold" || m.type === "italic") return [{ type: m.type }];
    const href = m.type === "link" && isObject(m.attrs) && typeof m.attrs.href === "string" ? clean(m.attrs.href) : "";
    return SAFE_ADDRESS.test(href) && href.length <= 2000 ? [{ type: "link", attrs: { href } }] : [];
  });
}

/** The description built again from the parts we know. null = it is not a description of ours. */
export function cleanDoc(raw: unknown): RichDoc | null {
  let nodes = 0;
  const read = (n: unknown, allowed: string[], depth: number): RichDoc | null => {
    if (!isObject(n) || typeof n.type !== "string" || !allowed.includes(n.type) || depth > MAX_DEPTH || ++nodes > MAX_NODES) return null;
    if (n.type === "text") {
      if (typeof n.text !== "string") return null;
      const marks = marksOf(n.marks);
      return { type: "text", text: clean(n.text), ...(marks.length && { marks }) };
    }
    if (n.type === "hardBreak") return { type: "hardBreak" };
    const content: RichDoc[] = [];
    if (n.content !== undefined && !Array.isArray(n.content)) return null;
    for (const x of n.content ?? []) {
      const part = read(x, INSIDE[n.type], depth + 1);
      if (!part) return null;
      content.push(part);
    }
    const start = n.type === "orderedList" && isObject(n.attrs) ? Number(n.attrs.start) : 1;
    return { type: n.type, ...(Number.isInteger(start) && start > 1 && start < 1_000_000 && { attrs: { start } }), ...(content.length && { content }) };
  };
  return read(raw, ["doc"], 0);
}

const body = z.unknown().transform((raw, ctx): RichDoc => {
  const read = cleanDoc(raw), doc = read && trimmed(read), words = doc ? wordsOf(doc).trim() : "";
  const wrong = !doc ? "The description could not be read. Write it again." : !words ? "Describe what you need help with."
    : words.length > BODY_MAX ? `Keep the description under ${BODY_MAX.toLocaleString("en")} characters.` : "";
  if (!doc || wrong) { ctx.addIssue({ code: "custom", message: wrong }); return z.NEVER; }
  return doc;
});

export const TicketInput = z.object({
  subject: z.string().overwrite((s) => s.replace(/[\p{Cc}\s]+/gu, " ").trim()).min(1, "Write a short subject.").max(SUBJECT_MAX, `Keep the subject under ${SUBJECT_MAX} characters.`),
  body,
  priority: z.enum(PRIORITIES, { error: "Choose a priority." }),
  issue: z.enum(ISSUE_TYPES, { error: "Choose an issue type." }),
  /** ids of files that were uploaded before */
  files: z.array(z.uuid()).max(MAX_FILES, `A ticket takes ${MAX_FILES} files at most.`).refine((x) => new Set(x).size === x.length, "A file was sent twice."),
});
export type TicketInput = z.infer<typeof TicketInput>;
