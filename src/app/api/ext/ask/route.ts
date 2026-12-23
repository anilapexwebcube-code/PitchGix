// Browser extension: best saved replies and an answer for a client message from any site.
import { connection } from "next/server";
import { and, desc, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { underAskLimit, userFromToken } from "@/lib/api-tokens";
import { aiEnabled } from "@/lib/ai";
import { answerQuery } from "@/lib/ai-replies";
import { visibleTo } from "@/lib/reply-desk";
import { fillReply } from "@/lib/saved-replies";

export const maxDuration = 60;

const Body = z.object({
  message: z.string().max(20_000),
  channel: z.enum(["whatsapp", "linkedin", "email", "other"]).default("other"),
  clientName: z.string().max(100).default(""),
  instruction: z.string().max(500).default(""),
});

export async function POST(req: Request) {
  await connection();
  const user = await userFromToken(req);
  if (!user) return Response.json({ error: "The token is not valid, was revoked, the account is off, or your team has no outreach access. Create a new one in PitchGix, in Reply Desk under Extension." }, { status: 401 });
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch {
    return Response.json({ error: "Bad request." }, { status: 400 });
  }
  if (!(await underAskLimit(user.id))) return Response.json({ error: "Too many questions in 10 minutes. Wait a little and try again." }, { status: 429 });
  try {
    const r = await answerQuery({ ...body, userId: user.id, source: "extension", senderName: user.name, useAi: await aiEnabled() });
    const ids = r.result.suggestions.map((s) => s.replyId);
    const rows = ids.length
      ? await db.select().from(t.savedReplies).where(and(inArray(t.savedReplies.id, ids), visibleTo(user.id))).orderBy(desc(t.savedReplies.useCount))
      : [];
    const [first = "", ...rest] = body.clientName.trim().split(/\s+/);
    const values: Record<string, string> = {
      first_name: first, last_name: rest.join(" "), full_name: body.clientName.trim(),
      sender_name: user.name, sender_first_name: user.name.split(/\s+/)[0] || "",
    };
    const byId = new Map(rows.map((x) => [x.id, x]));
    return Response.json({
      id: r.id, ai: r.result.ai, summary: r.result.summary, questions: r.result.questions,
      answer: r.answer, factsUsed: r.result.factsUsed, missing: r.result.missing,
      suggestions: r.result.suggestions.filter((s) => byId.has(s.replyId)).map((s) => {
        const x = byId.get(s.replyId)!;
        return { id: x.id, title: x.title, match: s.match, reason: s.reason, text: fillReply(x.body, values, r.id).text };
      }),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (!msg || /failed query|relation|column|syntax/i.test(msg)) {
      console.error("[ext/ask]", e);
      return Response.json({ error: "Something went wrong on the server. Try again." }, { status: 500 });
    }
    return Response.json({ error: msg }, { status: 502 });
  }
}
