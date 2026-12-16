"use server";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, t } from "@/db";
import { audit, requireAnyTool } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { EXTENSION_TOOLS, createToken } from "@/lib/api-tokens";
import type { ActionResult } from "@/components/forms";

/** Returns the new token once; it is never shown again. */
export async function newToken(name: string): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const user = await requireAnyTool(EXTENSION_TOOLS);
  try {
    const token = await createToken(user.id, String(name || ""));
    await audit(user.id, "api_token.create", { name: String(name || "").slice(0, 60) });
    revalidatePath("/extension");
    return { ok: true, token };
  } catch (e) {
    return { ok: false, error: e instanceof Error && !/failed query/i.test(e.message) ? e.message : "Could not create the token. Try again." };
  }
}

export async function revokeToken(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireAnyTool(EXTENSION_TOOLS);
  return run(async () => {
    const id = str(f, "id");
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Token not found.");
    await db.update(t.apiTokens).set({ revokedAt: new Date() })
      .where(and(eq(t.apiTokens.id, id), eq(t.apiTokens.userId, user.id), isNull(t.apiTokens.revokedAt)));
    await audit(user.id, "api_token.revoke", { id });
    revalidatePath("/extension");
    return "Token revoked. The extension using it stops working.";
  });
}
