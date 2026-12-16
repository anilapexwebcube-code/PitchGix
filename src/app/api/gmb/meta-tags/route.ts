import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { generateMetaTags, MetaTagError } from "@/lib/meta-tags";

const MAX_BODY_BYTES = 4_096;
export const maxDuration = 60;

const Body = z.object({
  url: z.string().trim().min(1).max(2_048),
  keyword: z.string().trim().max(120).optional().default(""),
});

function isCrossOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin !== new URL(request.url).origin;
  } catch {
    return true;
  }
}

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new MetaTagError("Provide a webpage URL to analyze.", 400);
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new MetaTagError("The request is too large.", 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new MetaTagError("The request body must be valid JSON.", 400);
  }
  const parsed = Body.safeParse(value);
  if (!parsed.success) throw new MetaTagError("Enter a webpage URL and a focus keyword under 120 characters.", 400);
  return parsed.data;
}

export async function POST(request: Request) {
  if (isCrossOrigin(request)) return Response.json({ message: "Cross-origin requests are not allowed." }, { status: 403 });
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return Response.json({ message: "Send the request as JSON." }, { status: 415 });
  }

  try {
    const user = await getCurrentUser();
    if (!user) return Response.json({ message: "Sign in to use the meta tag generator." }, { status: 401 });
    if (!user.tools.includes("gmb_meta_tags")) return Response.json({ message: "You don't have access to this tool." }, { status: 403 });
    const settings = await getSettings();
    if (settings.require2fa && !user.totpEnabled) {
      return Response.json({ message: "Set up two-step sign-in before using this tool." }, { status: 403 });
    }

    const body = await readBody(request);
    const result = await generateMetaTags({ ...body, userId: user.id });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof MetaTagError) {
      return Response.json({ message: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });
    }
    const message = error instanceof Error ? error.message : "";
    if (message && !/failed query|relation|column|syntax/i.test(message)) {
      return Response.json({ message }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
    console.error("[gmb/meta-tags]", error);
    return Response.json({ message: "Something went wrong on the server. Please try again." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
