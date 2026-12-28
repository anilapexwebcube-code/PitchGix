// What the support API routes share: sign-in and errors as plain messages. Support is open to every signed-in user.
import "server-only";
import { unstable_rethrow } from "next/navigation";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { ToolRequestError, isCrossOrigin, jsonError, jsonOk, readBytes } from "@/lib/gmb/tool-request";
import { getSettings } from "@/lib/settings";
import { SupportError } from "./store";
import { PART_BYTES } from "./tickets";

/** One part of an uploaded file: it is the request body. */
export const partOf = async (request: Request) => Buffer.from(await readBytes(request, PART_BYTES, "The upload was not complete. Try again."));

export async function supportApi(request: Request, fn: (user: CurrentUser) => Promise<unknown>): Promise<Response> {
  try {
    if (request.method !== "GET" && isCrossOrigin(request)) return jsonError("Cross-origin requests aren’t allowed.", 403);
    const user = await getCurrentUser();
    if (!user) return jsonError("Your session has ended. Sign in again in another tab, then try once more.", 401);
    if (!user.totpEnabled && (await getSettings()).require2fa) return jsonError("Set up two-step sign-in in your account first.", 403);
    const result = await fn(user);
    return result instanceof Response ? result : jsonOk(result ?? { ok: true });
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof SupportError || e instanceof ToolRequestError) return jsonError(e.message, e.status);
    console.error("[support]", e);
    return jsonError("Something went wrong on the server. Try again; if it keeps happening, tell your admin.", 500);
  }
}
