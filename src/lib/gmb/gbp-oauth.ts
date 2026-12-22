import "server-only";
// The Google sign-in for Business profiles. It shares /api/oauth/google/callback with Gmail and site audits:
// the signed state says which flow it is ("gbp" for a signed-in user, "gbp-invite" for a client using an invite link).
import { redirect } from "next/navigation";
import { audit, clientIp, requireAnyTool } from "@/lib/auth";
import { randomToken, sign, verify } from "@/lib/crypto";
import { consumeRateLimit } from "@/lib/rate-limit";
import { notify } from "@/lib/notify";
import { BUSINESS_TOOLS } from "@/lib/tools";
import { exchangeGbpCode, gbpAuthUrl, gbpStatus, readInvite, saveConnection } from "./gbp";

const PAGE = "/gmb/businesses/google";
const MAX_AGE = 15 * 60_000;
type State = { u: string; ts: number; n: string; k: "gbp" | "gbp-invite"; i?: string };

const signed = (st: State) => {
  const p = Buffer.from(JSON.stringify(st)).toString("base64url");
  return `${p}.${sign(p, "oauth")}`;
};

function readState(params: URLSearchParams): State | null {
  const [p, s] = (params.get("state") || "").split(".");
  if (!p || !verify(p, "oauth", s)) return null;
  try { return JSON.parse(Buffer.from(p, "base64url").toString("utf8")) as State; } catch { return null; }
}

const googleSaid = (params: URLSearchParams) =>
  params.get("error") === "access_denied" ? "The Google sign-in was cancelled." : `Google said: ${params.get("error_description") || params.get("error")}`;

/** "Connect a Google account": the signed-in user's own sign-in. */
export async function startGbp() {
  const user = await requireAnyTool(BUSINESS_TOOLS);
  const fail = (m: string): never => redirect(`${PAGE}?gbp=error&reason=${encodeURIComponent(m)}`);
  const s = await gbpStatus();
  if (!s.google) fail("Google sign-in is not set up. An admin adds the Google OAuth client in Settings.");
  if (!s.api) fail("Google has not switched on Business Profile access for PitchGix yet.");
  let url = "";
  try { url = await gbpAuthUrl(signed({ u: user.id, ts: Date.now(), n: randomToken(8), k: "gbp" })); } catch (e) { fail((e as Error).message); }
  redirect(url);
}

export async function finishGbp(params: URLSearchParams) {
  const user = await requireAnyTool(BUSINESS_TOOLS);
  const fail = (m: string): never => redirect(`${PAGE}?gbp=error&reason=${encodeURIComponent(m)}`);
  const st = readState(params);
  if (params.get("error")) fail(googleSaid(params));
  if (!st || st.u !== user.id || Date.now() - st.ts > MAX_AGE) fail("The sign-in took too long or was started by another user. Try again.");
  const code = params.get("code");
  if (!code) fail("Google returned no sign-in code.");
  let acct: Awaited<ReturnType<typeof exchangeGbpCode>>;
  try { acct = await exchangeGbpCode(code!); } catch (e) { return fail((e as Error).message); }
  const id = await saveConnection(user.id, acct, false);
  await audit(user.id, "gbp.connect", { email: acct.email });
  redirect(`${PAGE}?gbp=connected&account=${encodeURIComponent(acct.email)}&connection=${id}`);
}

/** The client pressed "Connect with Google" on an invite link: no PitchGix account needed. */
export async function startGbpInvite(token: string) {
  const page = `/r/connect/${encodeURIComponent(token)}`;
  const inv = await readInvite(token);
  if (!inv) redirect(`${page}?error=link`);
  const ip = (await clientIp()) ?? "unknown";
  if (!(await consumeRateLimit(`gbp-invite:${ip}`, { max: 20, windowMin: 60, lockMin: 60 }))) redirect(`${page}?error=busy`);
  const s = await gbpStatus();
  if (!s.google || !s.api) redirect(`${page}?error=off`);
  let url = "";
  try { url = await gbpAuthUrl(signed({ u: inv!.ownerId, ts: Date.now(), n: randomToken(8), k: "gbp-invite", i: token })); } catch { redirect(`${page}?error=off`); }
  redirect(url);
}

export async function finishGbpInvite(params: URLSearchParams) {
  const st = readState(params);
  const inv = st?.i ? await readInvite(st.i) : null;
  const done = (ok: boolean, why = "") => redirect(`/r/connect/done?${new URLSearchParams({ ...(ok ? { ok: "1" } : { why }), agency: inv?.agency ?? "" })}`);
  if (!st || !inv || inv.ownerId !== st.u || Date.now() - st.ts > MAX_AGE) done(false, "The link has expired or the sign-in took too long.");
  if (params.get("error")) done(false, googleSaid(params));
  const code = params.get("code");
  if (!code) done(false, "Google returned no sign-in code.");
  let acct: Awaited<ReturnType<typeof exchangeGbpCode>>;
  try { acct = await exchangeGbpCode(code!); } catch (e) { return done(false, (e as Error).message); }
  await saveConnection(inv!.ownerId, acct, true);
  await audit(inv!.ownerId, "gbp.invite_connected", { email: acct.email });
  await notify([inv!.ownerId], { kind: "gbp", title: `${acct.email} connected their Google Business Profile`, body: "Tick the profiles to add under Business accounts.", href: PAGE }).catch(() => {});
  done(true);
}
