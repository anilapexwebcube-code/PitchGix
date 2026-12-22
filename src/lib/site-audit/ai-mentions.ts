import "server-only";
// Does ChatGPT name the business when a customer asks? Five questions a local customer would type, each answered
// in its own request with no hint of the business, then a check of whether the answer names it.
// This is the model's own knowledge (no live web search), which is what a person gets from a plain chat.
import { z } from "zod";
import { AI_MODEL, askStructured } from "@/lib/ai";
import type { AiMentions, SiteSettings } from "./types";

const Questions = z.object({ questions: z.array(z.string()).min(3).max(5) });
const Answer = z.object({
  answer: z.string(),
  businesses: z.array(z.object({ name: z.string(), website: z.string() })).max(10),
});

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const host = (s: string) => { try { return new URL(/^https?:/i.test(s) ? s : `https://${s}`).hostname.replace(/^www\./, ""); } catch { return ""; } };

/** True when a named business is this one: its website's host matches, or the name matches as whole words. */
export function isUs(b: { name: string; website: string }, name: string, domain: string): boolean {
  const h = host(b.website);
  if (h && (h === domain || h.endsWith(`.${domain}`))) return true;
  const n = norm(name);
  return n.length >= 4 && ` ${norm(b.name)} `.includes(` ${n} `);
}

export async function checkAiMentions(o: { userId: string; domain: string; settings: SiteSettings; about: string; searches: string[] }): Promise<AiMentions> {
  const place = [o.settings.city, o.settings.region].filter(Boolean).join(", ");
  const { questions } = await askStructured({
    feature: "site_ai_mentions", userId: o.userId, name: "questions", schema: Questions,
    system: "You write the questions a local customer types into ChatGPT when looking for a business to hire. Plain words, one need per question, no business names.",
    input: [
      `Write 5 questions a customer${place ? ` in ${place}` : ""} would ask to find a business like this one.`,
      `What the business offers (from its home page): ${o.about.slice(0, 600)}`,
      o.searches.length ? `Searches that already bring it visitors: ${o.searches.slice(0, 10).join("; ")}` : "",
      place ? `Each question names ${place}.` : "",
    ].filter(Boolean).join("\n"),
  });
  const answers = await Promise.all(questions.slice(0, 5).map((q) => askStructured({
    feature: "site_ai_mentions", userId: o.userId, name: "answer", schema: Answer,
    system: "You are a helpful assistant. Answer the question as you normally would. Then list the businesses your answer recommends, in the order you recommend them, with their website if you know it (empty string if not).",
    input: q,
  }).then((a) => ({ q, a }), () => ({ q, a: null }))));
  return {
    at: new Date().toISOString(), model: AI_MODEL,
    questions: answers.map(({ q, a }) => {
      const named = a?.businesses.map((b) => b.name).slice(0, 10) ?? [];
      const i = a ? a.businesses.findIndex((b) => isUs(b, o.settings.businessName, o.domain)) : -1;
      return { q, mentioned: i >= 0, position: i >= 0 ? i + 1 : null, named };
    }),
  };
}
