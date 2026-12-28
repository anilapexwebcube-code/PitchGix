// The logo of a person's reports: the picture itself (the request body), or the address of one on the web ({ url }).
// A route and not a server action, because those take less than 1 MB.
import { connection } from "next/server";
import { audit, getCurrentUser } from "@/lib/auth";
import { ToolRequestError, isCrossOrigin, jsonError, jsonOk, readBytes } from "@/lib/gmb/tool-request";
import { FetchError, safeGetFile } from "@/lib/gmb/safe-fetch";
import { REPORT_LOGO_MAX_BYTES } from "@/lib/look/logo";
import { consumeRateLimit } from "@/lib/rate-limit";
import { makesReports } from "@/lib/report-brand/rules";
import { saveBrandLogo } from "@/lib/report-brand/store";
import { getSettings } from "@/lib/settings";
import { revalidatePath } from "next/cache";

const TOO_LARGE = "The picture is over 2 MB. Pick a smaller one.";

export async function POST(req: Request) {
  await connection();
  try {
    if (isCrossOrigin(req)) return jsonError("Cross-origin requests aren’t allowed.", 403);
    const u = await getCurrentUser();
    if (!u) return jsonError("Your session has ended. Sign in again in another tab, then try once more.", 401);
    if (!u.totpEnabled && (await getSettings()).require2fa) return jsonError("Set up two-step sign-in first.", 403);
    if (!makesReports(u.tools)) return jsonError("Your team has no tool that makes client reports.", 403);
    if (!(await consumeRateLimit(`report-logo:${u.id}`, { max: 40, windowMin: 60, lockMin: 15 }))) return jsonError("That was a lot of logos. Wait 15 minutes, then try again.", 429);
    const typed = req.headers.get("content-type")?.startsWith("application/json");
    const bytes = Buffer.from(await readBytes(req, typed ? 4_000 : REPORT_LOGO_MAX_BYTES, TOO_LARGE));
    let file: Buffer = bytes;
    if (typed) {
      let url = "";
      try { url = String((JSON.parse(bytes.toString("utf8")) as { url?: unknown }).url ?? ""); } catch { /* said below */ }
      if (!/^https?:\/\/\S+$/i.test(url.trim())) return jsonError("Paste the full address of the picture, starting with https://", 400);
      const r = await safeGetFile(url.trim(), { timeoutMs: 10_000, maxBytes: REPORT_LOGO_MAX_BYTES });
      if (r.status !== 200) return jsonError(`That address answered with an error (${r.status}). Open it in your browser to check it.`, 400);
      if (r.cut) return jsonError(TOO_LARGE, 400);
      file = r.bytes;
    }
    try { await saveBrandLogo(u.id, file); } catch (e) { return jsonError((e as Error).message, 400); }
    await audit(u.id, "account.report_logo");
    revalidatePath("/account");
    return jsonOk({ message: "Your logo is on your reports." });
  } catch (e) {
    if (e instanceof ToolRequestError) return jsonError(e.message, e.status);
    if (e instanceof FetchError) return jsonError(`The picture could not be read. ${e.message}`, 400);
    console.error("[report logo]", e);
    return jsonError("The logo could not be saved. Try again.", 500);
  }
}
