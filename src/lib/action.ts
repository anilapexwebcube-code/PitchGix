import "server-only";
import { unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import type { ActionResult } from "@/components/forms";

/** Runs a server action body: turns thrown errors into a message for the form, refreshes the UI on success. */
export async function run(fn: () => Promise<string | void>): Promise<ActionResult> {
  try {
    const message = await fn();
    revalidatePath("/", "layout");
    return { ok: true, message: message || undefined };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof ZodError) return { ok: false, error: e.issues.map((i) => `${i.path.join(".") || "value"}: ${i.message}`).join("; ") };
    const msg = (e as Error).message || String(e);
    if (/duplicate key value/i.test(msg)) return { ok: false, error: "That already exists." };
    return { ok: false, error: msg };
  }
}

export const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
export const bool = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";
export const int = (f: FormData, k: string, def = 0) => {
  const n = parseInt(String(f.get(k) ?? ""), 10);
  return Number.isFinite(n) ? n : def;
};
