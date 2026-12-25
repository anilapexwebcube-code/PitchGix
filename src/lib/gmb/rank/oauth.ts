import "server-only";
// Connecting Search Console from Rank alerts. The account is the same one Site audit uses (google_links), so a user
// who connected it there finds it here. Shares /api/oauth/google/callback: the signed state says which flow it is.
import { redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { db, t } from "@/db";
import { audit, requireTool } from "@/lib/auth";
import { randomToken, sign } from "@/lib/crypto";
import { dataAuthUrl, exchangeDataCode, saveLink } from "@/lib/site-audit/google";

type State = { u: string; ts: number; n: string; k: "rank" };
const BACK = "/gmb/rank-alerts/new";
const fail = (m: string): never => redirect(`${BACK}?google_error=${encodeURIComponent(m)}`);

export async function startRankGoogle() {
  const user = await requireTool("gmb_rank_alerts");
  const payload = Buffer.from(JSON.stringify({ u: user.id, ts: Date.now(), n: randomToken(8), k: "rank" } satisfies State)).toString("base64url");
  let url: string;
  try { url = await dataAuthUrl(`${payload}.${sign(payload, "oauth")}`); } catch (e) { return fail((e as Error).message); }
  redirect(url);
}

/** The callback has already checked the state's signature. */
export async function finishRankGoogle(params: URLSearchParams) {
  const user = await requireTool("gmb_rank_alerts");
  const st = JSON.parse(Buffer.from((params.get("state") || "").split(".")[0], "base64url").toString("utf8")) as State;
  if (params.get("error") === "access_denied") fail("The Google sign-in was cancelled. Connect again when you are ready.");
  if (params.get("error")) fail(`Google said: ${params.get("error_description") || params.get("error")}`);
  if (st.u !== user.id || Date.now() - st.ts > 15 * 60_000) fail("The sign-in took too long or was started by another user. Try again.");
  const code = params.get("code");
  if (!code) fail("Google returned no sign-in code.");
  let acct: Awaited<ReturnType<typeof exchangeDataCode>>;
  try { acct = await exchangeDataCode(code!); } catch (e) { return fail((e as Error).message); }
  if (!acct.scopes.includes("webmasters")) fail("Tick Search Console on Google's page: the positions come from it.");
  const linkId = await saveLink(user.id, acct);
  // websites whose account was gone, or had stopped working, are read again
  await db.update(t.rankTrackers).set({ linkId }).where(and(eq(t.rankTrackers.ownerId, user.id), isNull(t.rankTrackers.linkId)));
  await db.update(t.rankTrackers).set({ nextAt: new Date() }).where(and(eq(t.rankTrackers.ownerId, user.id), eq(t.rankTrackers.linkId, linkId)));
  await audit(user.id, "rank.connect", { email: acct.email });
  redirect(`${BACK}?google=linked`);
}
