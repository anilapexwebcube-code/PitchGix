// Shared logic for /api/oauth/{google,microsoft}/{start,callback}.
import "server-only";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { db, t } from "@/db";
import { audit, getCurrentUser } from "./auth";
import { encrypt, randomToken, sign, verify } from "./crypto";
import { authUrl, exchangeCode, forgetToken, type OAuthProvider } from "./mail/oauth";
import { getSettings } from "./settings";
import { homeFor } from "./tools";

export async function startOAuth(p: OAuthProvider, hint?: string | null) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  // connecting a mailbox is part of the outreach tools
  if (!user.tools.includes("outreach")) redirect(homeFor(user.tools));
  const payload = Buffer.from(JSON.stringify({ u: user.id, ts: Date.now(), n: randomToken(8) })).toString("base64url");
  let url: string;
  try {
    url = await authUrl(p, `${payload}.${sign(payload, "oauth")}`, hint || undefined);
  } catch (e) {
    redirect(`/mailboxes/new?type=${p}&error=${encodeURIComponent((e as Error).message)}`);
  }
  redirect(url);
}

export async function finishOAuth(p: OAuthProvider, params: URLSearchParams) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  // connecting a mailbox is part of the outreach tools
  if (!user.tools.includes("outreach")) redirect(homeFor(user.tools));
  const fail = (msg: string): never => redirect(`/mailboxes/new?type=${p}&error=${encodeURIComponent(msg)}`);
  if (params.get("error")) fail(`${p === "gmail" ? "Google" : "Microsoft"} said: ${params.get("error_description") || params.get("error")}`);
  const [payload, sig] = (params.get("state") || "").split(".");
  if (!payload || !verify(payload, "oauth", sig)) fail("The sign-in response could not be verified. Try again.");
  const st = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { u: string; ts: number };
  if (st.u !== user.id || Date.now() - st.ts > 15 * 60_000) fail("The sign-in took too long or was started by another user. Try again.");
  const code = params.get("code");
  if (!code) fail("No authorization code was returned.");

  let acct: Awaited<ReturnType<typeof exchangeCode>>;
  try {
    acct = await exchangeCode(p, code!);
  } catch (e) {
    return fail((e as Error).message);
  }
  const existing = await db.query.mailboxes.findFirst({ where: sql`lower(${t.mailboxes.email}) = ${acct.email}` });
  let id: string;
  if (existing) {
    if (existing.provider !== p) fail(`${acct.email} is already added as a ${existing.provider.toUpperCase()} mailbox. Delete that one first.`);
    await db.update(t.mailboxes).set({ secretEnc: encrypt(acct.refreshToken), status: "active", lastError: null }).where(sql`${t.mailboxes.id} = ${existing.id}`);
    forgetToken(existing.id);
    id = existing.id;
  } else {
    const s = await getSettings();
    const [row] = await db.insert(t.mailboxes).values({
      provider: p, email: acct.email, fromName: acct.name || user.name, ownerId: user.id, secretEnc: encrypt(acct.refreshToken),
      timezone: s.timezone, warmupStartedAt: new Date(), saveSentCopy: false,
    }).returning({ id: t.mailboxes.id });
    id = row.id;
  }
  await audit(user.id, "mailbox.oauth-connect", { email: acct.email, provider: p });
  redirect(`/mailboxes/${id}?connected=1`);
}
