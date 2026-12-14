// Browser extension: a suggested saved reply was copied, so count it as used.
import { connection } from "next/server";
import { userFromToken } from "@/lib/api-tokens";
import { recordReplyUses } from "@/lib/reply-desk";

export async function POST(req: Request) {
  await connection();
  const user = await userFromToken(req);
  if (!user) return Response.json({ error: "Not signed in." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { replyId?: unknown } | null;
  await recordReplyUses(user.id, null, typeof body?.replyId === "string" ? body.replyId : "");
  return Response.json({ ok: true });
}
