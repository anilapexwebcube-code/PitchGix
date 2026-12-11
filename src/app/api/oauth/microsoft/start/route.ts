import { connection, type NextRequest } from "next/server";
import { startOAuth } from "@/lib/oauth-routes";

export async function GET(req: NextRequest) {
  await connection();
  return startOAuth("microsoft", req.nextUrl.searchParams.get("hint"));
}
