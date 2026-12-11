// Open-tracking pixel. Always answers with the GIF, even if recording fails.
import { connection, type NextRequest } from "next/server";
import { recordOpen } from "@/lib/track-events";
import { pixelResponse } from "@/lib/tracking";

export async function GET(req: NextRequest, ctx: RouteContext<"/t/o/[id]">) {
  await connection();
  const { id } = await ctx.params;
  try {
    await recordOpen(id.replace(/\.gif$/i, ""), {
      ip: (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || null,
      ua: req.headers.get("user-agent") || "",
      method: req.method,
    });
  } catch (e) {
    console.error("[track] open", e);
  }
  return pixelResponse();
}
