import "server-only";
// Linking a Google account to a site audit (Search Console + Analytics). Shares /api/oauth/google/callback with Gmail:
// the signed state says which flow it is.
import { redirect } from "next/navigation";
import { audit, requireTool } from "@/lib/auth";
import { randomToken, sign, verify } from "@/lib/crypto";
import { isUuid } from "@/lib/scope";
import { db, t } from "@/db";
import { eq } from "drizzle-orm";
import { dataAuthUrl, exchangeDataCode, googleOptions, saveLink } from "./google";
import { loadProject } from "./run";

type State = { u: string; ts: number; n: string; k?: string; p?: string; w?: 1 };

/** The flow a Google callback belongs to, read from its signed state ("data" for site audits). */
export function stateKind(state: string | null): string {
  const [payload, sig] = (state || "").split(".");
  if (!payload || !verify(payload, "oauth", sig)) return "";
  try { return (JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as State).k ?? ""; } catch { return ""; }
}

/** `setup`: started from the set-up wizard, so the sign-in comes back to it. */
export async function startGoogleData(projectId: string, setup = false) {
  const user = await requireTool("gmb_site_audit");
  if (!isUuid(projectId) || !(await loadProject(projectId, user))) redirect("/gmb/site-audit");
  const back = setup ? `/gmb/site-audit/new?project=${projectId}` : `/gmb/site-audit/${projectId}?tab=settings`;
  const payload = Buffer.from(JSON.stringify({ u: user.id, ts: Date.now(), n: randomToken(8), k: "data", p: projectId, ...(setup ? { w: 1 as const } : {}) } satisfies State)).toString("base64url");
  let url: string;
  try {
    url = await dataAuthUrl(`${payload}.${sign(payload, "oauth")}`);
  } catch (e) {
    redirect(`${back}&google_error=${encodeURIComponent((e as Error).message)}`);
  }
  redirect(url);
}

export async function finishGoogleData(params: URLSearchParams) {
  const user = await requireTool("gmb_site_audit");
  const [payload] = (params.get("state") || "").split(".");
  const st = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as State;
  const back = !st.p || !isUuid(st.p) ? "/gmb/site-audit" : st.w ? `/gmb/site-audit/new?project=${st.p}` : `/gmb/site-audit/${st.p}?tab=settings`;
  const fail = (m: string): never => redirect(`${back}${back.includes("?") ? "&" : "?"}google_error=${encodeURIComponent(m)}`);
  if (params.get("error") === "access_denied") fail("The Google sign-in was cancelled. Connect again, or skip this for now.");
  if (params.get("error")) fail(`Google said: ${params.get("error_description") || params.get("error")}`);
  if (st.u !== user.id || Date.now() - st.ts > 15 * 60_000) fail("The sign-in took too long or was started by another user. Try again.");
  const project = st.p ? await loadProject(st.p, user) : null;
  if (!project) fail("This audit is not in your list.");
  const code = params.get("code");
  if (!code) fail("Google returned no sign-in code.");
  let acct: Awaited<ReturnType<typeof exchangeDataCode>>;
  try { acct = await exchangeDataCode(code!); } catch (e) { return fail((e as Error).message); }
  const linkId = await saveLink(user.id, acct);
  // start from the property that matches the site (the user confirms or changes it)
  const opts = await googleOptions(linkId, user.id, project!.domain).catch(() => null);
  const site = project!.domain.replace(/^www\./, "");
  const gscSite = opts?.gsc.find((x) => x === `sc-domain:${site}` || x.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") === site) ?? "";
  const google = { linkId, gscSite, gaProperty: "", gaName: "" };
  await db.update(t.siteProjects).set({ settings: { ...project!.settings, google } }).where(eq(t.siteProjects.id, project!.id));
  await audit(user.id, "site_audit.google_link", { project: project!.id, email: acct.email });
  redirect(`${back}&google=linked`);
}
