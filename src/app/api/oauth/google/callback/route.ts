import { connection, type NextRequest } from "next/server";
import { finishOAuth } from "@/lib/oauth-routes";
import { finishGoogleData, stateKind } from "@/lib/site-audit/google-oauth";
import { finishRankGoogle } from "@/lib/gmb/rank/oauth";
import { finishGbp, finishGbpInvite } from "@/lib/gmb/gbp-oauth";

// One redirect address for every Google flow; the signed state says which one it is. Each flow checks the sign-in
// itself, except a client's invite (no PitchGix account), so the proxy lets this address through.
export async function GET(req: NextRequest) {
  await connection();
  const params = req.nextUrl.searchParams;
  const kind = stateKind(params.get("state"));
  if (kind === "data") return finishGoogleData(params);
  if (kind === "rank") return finishRankGoogle(params);
  if (kind === "gbp") return finishGbp(params);
  if (kind === "gbp-invite") return finishGbpInvite(params);
  return finishOAuth("gmail", params);
}
