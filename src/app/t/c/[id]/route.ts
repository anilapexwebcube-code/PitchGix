// Click tracking: records the click, then redirects to the original link. The link is HMAC-signed,
// so this URL cannot be used as an open redirect to some other site.
import { connection, type NextRequest } from "next/server";
import { verify } from "@/lib/crypto";
import { recordClick } from "@/lib/track-events";

async function handle(req: NextRequest, ctx: RouteContext<"/t/c/[id]">) {
  await connection();
  const { id } = await ctx.params;
  const u = req.nextUrl.searchParams.get("u") || "";
  let url = "";
  try { url = Buffer.from(u, "base64url").toString("utf8"); } catch { /* invalid */ }
  if (!/^https?:\/\//i.test(url) || !verify(id + "|" + url, "click", req.nextUrl.searchParams.get("s"))) {
    return new Response("This link is not valid.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  try {
    await recordClick(id, url, {
      ip: (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || null,
      ua: req.headers.get("user-agent") || "",
      method: req.method,
    });
  } catch (e) {
    console.error("[track] click", e);
  }
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}

export const GET = handle;
export const HEAD = handle;
