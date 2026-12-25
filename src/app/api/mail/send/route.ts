import { revalidatePath } from "next/cache";
import { mailApi } from "@/lib/webmail/http";
import { sendQueued } from "@/lib/webmail/drafts";

export const maxDuration = 60;

/** Sends a waiting email now: called when the undo time is over, and by "Send now" in Scheduled. */
export const POST = (request: Request) => mailApi(request, async (user) => {
  const { id } = (await request.json().catch(() => ({}))) as { id?: unknown };
  try {
    const r = await sendQueued(user.id, String(id ?? ""));
    revalidatePath("/", "layout");
    if (!r) return { ok: true, message: "" }; // already sent, or taken back
    const copies = r.copies ? ` and ${r.copies} more` : "";
    return { ok: true, message: r.refused.length ? `Sent, but the mail server refused ${r.refused.join(", ")}. Everyone else got it.` : `Email sent to ${r.to}${copies}.` };
  } catch (e) {
    revalidatePath("/", "layout");
    return { ok: false, error: (e as Error).message };
  }
});
