// What the Link Building API routes share: sign-in, reading the request and turning errors into answers.
import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { ToolRequestError, isCrossOrigin, jsonError, jsonOk, readBytes, readJson } from "@/lib/gmb/tool-request";
import { getSettings } from "@/lib/settings";
import { IMAGE_MAX, IMAGE_TOO_LARGE } from "./images";
import { LinkError } from "./store";

const Uuid = z.uuid();
export const uuid = (s: string) => { if (!Uuid.safeParse(s).success) throw new LinkError("This campaign no longer exists.", 404); return s; };
export async function body<T>(request: Request, shape: z.ZodType<T>, maxBytes = 1_000_000): Promise<T> {
  const r = shape.safeParse(await readJson(request, maxBytes));
  if (!r.success) throw new LinkError("Some details are not in the right form.", 400, r.error.issues.slice(0, 20).map((i) => `${i.path.join(".") || "body"}: ${i.message}`));
  return r.data;
}

/** An uploaded image: the file is the request body. */
export const imageBody = async (request: Request) => Buffer.from(await readBytes(request, IMAGE_MAX, IMAGE_TOO_LARGE));

/** Runs a route for a signed-in teammate who has the tool. Changes must come from the app's own pages. */
export async function api(request: Request, fn: (user: CurrentUser) => Promise<unknown>, opts: { admin?: boolean; created?: boolean } = {}): Promise<Response> {
  const changes = request.method !== "GET";
  try {
    if (changes && isCrossOrigin(request)) return jsonError("Cross-origin requests aren’t allowed.", 403);
    const user = await getCurrentUser();
    if (!user) return jsonError("Your session has ended. Sign in again in another tab, then try once more.", 401);
    if (!user.totpEnabled && (await getSettings()).require2fa) return jsonError("Set up two-step sign-in in your account first.", 403);
    if (!user.tools.includes("link_building")) return jsonError("Your team does not have this tool.", 403);
    if (opts.admin && user.role !== "admin") return jsonError("Only an admin can do this.", 403);
    const result = await fn(user);
    if (changes) revalidatePath("/link-building", "layout");
    if (result instanceof Response) return result;
    return opts.created ? Response.json(result, { status: 201, headers: { "Cache-Control": "no-store" } }) : jsonOk(result ?? { ok: true });
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof LinkError) return jsonError(e.message, e.status, { ...(e.problems && { problems: e.problems }), ...(e.short && { short: e.short }) });
    if (e instanceof ToolRequestError) return jsonError(e.message, e.status);
    console.error("[link-campaigns]", e);
    return jsonError("Something went wrong on the server. Try again; if it keeps happening, tell your admin.", 500);
  }
}
