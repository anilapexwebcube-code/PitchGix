// Browser extension: check the token and say who it belongs to.
import { connection } from "next/server";
import { EXTENSION_TOOLS, userFromToken } from "@/lib/api-tokens";
import { aiEnabled } from "@/lib/ai";

export async function GET(req: Request) {
  await connection();
  const user = await userFromToken(req, EXTENSION_TOOLS);
  if (!user) return Response.json({ error: "The token is not valid, was revoked, the account is off, or your team has no Reply Desk or Business Profile audit access. Create a new one in PitchGix under Browser extension." }, { status: 401 });
  return Response.json({
    name: user.name, email: user.email, ai: await aiEnabled(),
    replyDesk: user.tools.includes("outreach"), gmb: user.tools.includes("gmb_audit"),
  });
}
