import { connection, type NextRequest } from "next/server";
import { finishOAuth } from "@/lib/oauth-routes";
import { finishGoogleData, stateKind } from "@/lib/site-audit/google-oauth";

export async function GET(req: NextRequest) {
  await connection();
  const params = req.nextUrl.searchParams;
  // one redirect address for both Google flows: a site audit's Search Console link says so in its signed state
  if (stateKind(params.get("state")) === "data") return finishGoogleData(params);
  return finishOAuth("gmail", params);
}
