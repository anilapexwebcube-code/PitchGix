"use client";
// What the cards of the Report branding tab share.
import type { ActionResult } from "@/components/forms";
import { toast } from "@/components/toast";

/** Runs a save and says what came of it. */
export async function act(fn: () => Promise<ActionResult>): Promise<boolean> {
  const r = await fn().catch(() => null);
  if (r?.ok) toast.success(r.message ?? "Saved."); else toast.error(r?.error ?? "That could not be saved. Check your connection and try again.");
  return !!r?.ok;
}
export const tick = "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-500";
