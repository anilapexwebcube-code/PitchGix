import "server-only";
// OpenAI client for the Reply Desk AI features. The key is saved (encrypted) on the Settings page.
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { z } from "zod";
import { db, t } from "@/db";
import { decrypt } from "./crypto";
import { getSettings } from "./settings";

/** The model the team chose for every AI feature (OpenAI GPT-6 Luna). */
export const AI_MODEL = "gpt-6-luna";
/** Price per 1M tokens in USD, from OpenAI's model page (standard processing). */
export const AI_PRICE = { input: 0.1, output: 0.5 };
/** The model for pictures: about 1 US cent for one in medium quality (OpenAI's price list, December 2026). */
export const IMAGE_MODEL = "gpt-image-2.5-flare";
const IMAGE_PRICE = { input: 5, output: 30 };

export async function aiEnabled(): Promise<boolean> {
  const enc = (await getSettings()).openaiKeyEnc;
  if (!enc) return false;
  try {
    decrypt(enc);
    return true;
  } catch {
    return false;
  }
}

async function client(timeout?: number): Promise<OpenAI> {
  const enc = (await getSettings()).openaiKeyEnc;
  if (!enc) throw new Error("AI is off. An admin can add an OpenAI API key in Settings, under AI replies.");
  return new OpenAI({ apiKey: decrypt(enc), ...(timeout ? { maxRetries: 0, timeout } : { maxRetries: 1, timeout: 45_000 }) });
}

/** Too many requests in a short time: the same request works a little later. */
export class AiBusyError extends Error {}
/** The account is out of credit or out of requests for today: trying again does not help. */
export class AiSpentError extends Error {}

/** Turns SDK errors into messages a teammate can act on. */
function friendly(e: unknown): Error {
  if (e instanceof OpenAI.AuthenticationError) return new Error("OpenAI did not accept the API key. An admin can update it in Settings, under AI replies.");
  if (e instanceof OpenAI.PermissionDeniedError) return new Error("This OpenAI key may not use the model. Check the key's project permissions on platform.openai.com.");
  if (e instanceof OpenAI.RateLimitError && e.code === "insufficient_quota") return new AiSpentError("The OpenAI account has no credit left. Add credit under Billing on platform.openai.com, then try again.");
  const day = e instanceof OpenAI.RateLimitError && e.message.match(/per day[^:]*(?:: Limit (\d[\d,]*\d|\d))?/i);
  if (day) return new AiSpentError(`This OpenAI account may make only ${day[1] ? `${day[1]} requests` : "a few requests"} a day, and today's are used up. An admin can add a payment method on platform.openai.com, under Billing, to raise the limit.`);
  // a limit that opens again only much later, such as the tokens of a free account
  const secs = e instanceof OpenAI.RateLimitError ? Number(e.headers?.get("retry-after")) || 0 : 0;
  if (secs > 600) return new AiSpentError(`This OpenAI account has used up what it may use for now. It opens again in about ${secs < 7200 ? `${Math.ceil(secs / 60)} minutes` : secs < 172_800 ? `${Math.round(secs / 3600)} hours` : `${Math.round(secs / 86_400)} days`}. An admin can add a payment method on platform.openai.com, under Billing, to raise the limit.`);
  if (e instanceof OpenAI.RateLimitError) return new AiBusyError("OpenAI is not taking more requests right now. Try again in a minute. If it keeps happening, look at Limits and Billing on platform.openai.com.");
  if (e instanceof OpenAI.APIConnectionError) return new Error("Could not reach OpenAI. Try again.");
  if (e instanceof OpenAI.APIError) return new Error(`OpenAI error${e.status ? ` ${e.status}` : ""}: ${e.message}`);
  return e instanceof Error ? e : new Error(String(e));
}

/**
 * One request with a fixed JSON answer shape. Responses are not stored at OpenAI (store: false).
 * Records the token use for the cost shown in Settings.
 */
export async function askStructured<S extends z.ZodType>(o: {
  feature: string; userId: string | null; system: string; input: string; schema: S; name: string;
  effort?: "none" | "low" | "medium" | "high"; maxOutputTokens?: number; /** ms; for someone who waits for the answer: then it is not tried twice */ timeout?: number;
}): Promise<z.infer<S>> {
  const ai = await client(o.timeout);
  let res;
  try {
    res = await ai.responses.parse({
      model: AI_MODEL,
      store: false,
      reasoning: { effort: o.effort ?? "low" },
      max_output_tokens: o.maxOutputTokens ?? 4000,
      input: [
        { role: "system", content: o.system },
        { role: "user", content: o.input },
      ],
      text: { format: zodTextFormat(o.schema, o.name) },
    });
  } catch (e) {
    throw friendly(e);
  }
  try {
    await db.insert(t.aiUsage).values({
      feature: o.feature, model: AI_MODEL, userId: o.userId,
      inputTokens: res.usage?.input_tokens ?? 0, outputTokens: res.usage?.output_tokens ?? 0,
    });
  } catch (e) {
    console.error("[ai] could not record usage", e);
  }
  if (res.output_parsed == null) {
    if (res.status === "incomplete") throw new Error("The AI answer was cut short. Try again.");
    throw new Error("The AI did not answer this one. Write the reply yourself or try again.");
  }
  return res.output_parsed as z.infer<S>;
}

/** Draws one picture (1536 x 1024 JPEG). Records the token use like every AI request. */
export async function drawPicture(o: { feature: string; userId: string | null; prompt: string }): Promise<Buffer> {
  const ai = await client();
  let res;
  try {
    // no second try: a picture that was drawn but came back late would be paid for twice
    res = await ai.images.generate({ model: IMAGE_MODEL, prompt: o.prompt.slice(0, 4000), n: 1, size: "1536x1024", quality: "medium", output_format: "jpeg", output_compression: 88 }, { maxRetries: 0, timeout: 42_000 });
  } catch (e) {
    if (e instanceof OpenAI.APIConnectionTimeoutError) throw new Error("The picture took too long. Try again.");
    if (e instanceof OpenAI.BadRequestError && e.code === "moderation_blocked") throw new Error("OpenAI did not want to draw this one. Change the words of the post, or use your own photo.");
    if (e instanceof OpenAI.PermissionDeniedError) throw new Error("This OpenAI account may not make pictures yet. OpenAI can ask for the organization to be verified first, on platform.openai.com.");
    throw friendly(e);
  }
  try {
    await db.insert(t.aiUsage).values({ feature: o.feature, model: IMAGE_MODEL, userId: o.userId, inputTokens: res.usage?.input_tokens ?? 0, outputTokens: res.usage?.output_tokens ?? 0 });
  } catch (e) { console.error("[ai] could not record usage", e); }
  const b64 = res.data?.[0]?.b64_json;
  if (!b64) throw new Error("OpenAI sent no picture back. Try again.");
  return Buffer.from(b64, "base64");
}

/** Estimated USD cost of the given token counts. */
export const aiCost = (input: number, output: number, model: string = AI_MODEL) => {
  const p = model === IMAGE_MODEL ? IMAGE_PRICE : AI_PRICE;
  return (input * p.input + output * p.output) / 1_000_000;
};

/** Checks a key without spending tokens (reads the model's details). */
export async function checkKey(key: string) {
  try {
    await new OpenAI({ apiKey: key, maxRetries: 0, timeout: 15_000 }).models.retrieve(AI_MODEL);
  } catch (e) {
    throw friendly(e);
  }
}
