import "server-only";
// What the inbox's API routes share: sign-in, the Sales Engagement tool, and errors as plain messages.
import { unstable_rethrow } from "next/navigation";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { ToolRequestError, jsonError, jsonOk } from "@/lib/gmb/tool-request";
import { getSettings } from "@/lib/settings";
import { FileError } from "./files";

/** Another website sent this request. Compared with the address the browser used: request.url can hold the server's own name instead. */
function fromElsewhere(request: Request) {
  const origin = request.headers.get("origin"), host = request.headers.get("x-forwarded-host")?.split(",")[0].trim() || request.headers.get("host");
  if (!origin) return false;
  try { return new URL(origin).host !== host; } catch { return true; }
}
const fail = (error: string, status: number) => jsonError(error, status, { ok: false, error });

export async function mailApi(request: Request, fn: (user: CurrentUser) => Promise<unknown>): Promise<Response> {
  try {
    if (request.method !== "GET" && fromElsewhere(request)) return fail("Cross-origin requests aren’t allowed.", 403);
    const user = await getCurrentUser();
    if (!user) return fail("Your session has ended. Sign in again in another tab, then try once more.", 401);
    if (!user.totpEnabled && (await getSettings()).require2fa) return fail("Set up two-step sign-in in your account first.", 403);
    if (!user.tools.includes("outreach")) return fail("Your team does not have this tool.", 403);
    const result = await fn(user);
    return result instanceof Response ? result : jsonOk(result ?? { ok: true });
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof FileError || e instanceof ToolRequestError) return fail(e.message, e.status);
    console.error("[mail]", e);
    return fail("Something went wrong on the server. Try again; if it keeps happening, tell your admin.", 500);
  }
}

/** A file as a download. Only pictures that are safe to show are shown (`show`). */
export function fileResponse(o: { name: string; mime: string; data: Buffer }, show = false): Response {
  const picture = show && /^image\/(png|jpeg|gif|webp)$/.test(o.mime);
  return new Response(new Uint8Array(o.data), {
    headers: {
      "Content-Type": picture ? o.mime : "application/octet-stream", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600",
      "Content-Disposition": `${picture ? "inline" : "attachment"}; filename="${o.name.replace(/[^\x20-\x7e]|["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(o.name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase())}`,
    },
  });
}
