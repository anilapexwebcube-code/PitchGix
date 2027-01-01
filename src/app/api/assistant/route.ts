// The assistant's panel. One address instead of Server Actions: those wait for each other, so a long step would hold up the page behind it.
import { z } from "zod";
import { unstable_rethrow } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ToolRequestError, jsonError, jsonOk, readJson } from "@/lib/gmb/tool-request";
import { getSettings } from "@/lib/settings";
import { AssistantError, ask, change, chats, forget, getRun, next, openChat, plainError, retry, start, stop } from "@/lib/assistant/store";
import { suggestFor } from "@/lib/assistant/suggest";
import { firstName } from "@/lib/assistant/talk";
import { KINDS, STEP_KINDS, TEXT_MAX, hasAssistant, type Opening, type StepKind } from "@/lib/assistant/types";

/** One piece of a step can take most of a minute: writing replies, or reading a listing and its surroundings. */
export const maxDuration = 60;

const id = z.uuid("This request was removed. Ask again."), off = z.array(z.enum(STEP_KINDS as [StepKind, ...StepKind[]])).max(STEP_KINDS.length);
const Body = z.discriminatedUnion("do", [
  z.object({ do: z.literal("open") }),
  z.object({ do: z.literal("ask"), text: z.string().trim().min(1, "Type what you need.").max(TEXT_MAX, `Use at most ${TEXT_MAX.toLocaleString("en")} characters.`), chatId: z.union([z.uuid(), z.literal("")]), businessId: z.union([z.uuid(), z.literal("")]), off: off.optional() }),
  z.object({ do: z.literal("change"), id, businessId: z.uuid().optional(), find: z.string().trim().min(2, "Type the business name.").max(2000).optional(), place: z.string().max(300).optional(), url: z.string().trim().max(2000).optional(), review: z.string().trim().min(3, "Paste the review first.").max(5000, "Use at most 5,000 characters of the review.").optional(), words: z.array(z.string().max(200)).max(20).optional(), size: z.number().int().min(3).max(13).nullable().optional(), off: off.optional() }),
  z.object({ do: z.literal("start"), id, off }),
  z.object({ do: z.enum(["next", "stop", "retry", "get", "chat", "forget"]), id }),
  z.object({ do: z.literal("chats") }),
]);

export async function POST(request: Request): Promise<Response> {
  try {
    const u = await getCurrentUser();
    if (!u) return jsonError("Your session has ended. Sign in again in another tab, then try once more.", 401);
    if (!u.totpEnabled && (await getSettings()).require2fa) return jsonError("Set up two-step sign-in in your account first.", 403);
    if (!hasAssistant(u.tools)) return jsonError("Your team has none of the tools the assistant uses.", 403);
    const b = Body.parse(await readJson(request, 20_000));
    switch (b.do) {
      case "open": {
        const suggestions = await suggestFor(u).catch((e) => { console.error("[assistant] suggestions", e); return []; });
        return jsonOk({ name: firstName(u.name), suggestions, kinds: STEP_KINDS.filter((k) => u.tools.includes(KINDS[k].tool)) } satisfies Opening);
      }
      case "ask": return jsonOk(await ask(u, b));
      case "change": return jsonOk({ run: await change(u, b.id, b) });
      case "start": return jsonOk(await start(u, b.id, b.off));
      case "next": return jsonOk({ run: await next(u, b.id) });
      case "stop": return jsonOk({ run: await stop(u, b.id) });
      case "retry": return jsonOk({ run: await retry(u, b.id) });
      case "get": return jsonOk({ run: await getRun(u, b.id) });
      case "chats": return jsonOk({ chats: await chats(u) });
      case "chat": return jsonOk({ runs: await openChat(u, b.id) });
      case "forget": await forget(u, b.id); return jsonOk({ ok: true });
    }
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof ToolRequestError) return jsonError(e.message, e.status);
    return jsonError(plainError(e, "Something went wrong. Try again."), e instanceof AssistantError || e instanceof z.ZodError ? 400 : 500);
  }
}
