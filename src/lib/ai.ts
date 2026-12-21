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

async function client(): Promise<OpenAI> {
  const enc = (await getSettings()).openaiKeyEnc;
  if (!enc) throw new Error("AI is off. An admin can add an OpenAI API key in Settings → AI replies.");
  return new OpenAI({ apiKey: decrypt(enc), maxRetries: 1, timeout: 45_000 });
}

/** Turns SDK errors into messages a teammate can act on. */
function friendly(e: unknown): Error {
  if (e instanceof OpenAI.AuthenticationError) return new Error("OpenAI did not accept the API key. An admin can update it in Settings → AI replies.");
  if (e instanceof OpenAI.PermissionDeniedError) return new Error("This OpenAI key may not use the model. Check the key's project permissions on platform.openai.com.");
  if (e instanceof OpenAI.RateLimitError) return new Error("OpenAI says too many requests or no credit left. Try again in a minute, or check billing on platform.openai.com.");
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
  effort?: "none" | "low" | "medium" | "high"; maxOutputTokens?: number;
}): Promise<z.infer<S>> {
  const ai = await client();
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

/** Estimated USD cost of the given token counts. */
export const aiCost = (input: number, output: number) => (input * AI_PRICE.input + output * AI_PRICE.output) / 1_000_000;

/** Checks a key without spending tokens (reads the model's details). */
export async function checkKey(key: string) {
  try {
    await new OpenAI({ apiKey: key, maxRetries: 0, timeout: 15_000 }).models.retrieve(AI_MODEL);
  } catch (e) {
    throw friendly(e);
  }
}
