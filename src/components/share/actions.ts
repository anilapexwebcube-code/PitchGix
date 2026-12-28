"use server";
// The password of a client link. No sign-in: whoever has the link may try, a few times.
import { revalidatePath } from "next/cache";
import { unlock } from "@/lib/share-links/visit";

export async function unlockAction(_: string, f: FormData): Promise<string> {
  try {
    const error = await unlock(String(f.get("token") ?? ""), String(f.get("password") ?? ""));
    if (!error) revalidatePath("/r", "layout");
    return error;
  } catch (e) { console.error("[client link]", e); return "That did not work. Try again."; }
}
