// Shared logic for /api/oauth/{google,microsoft}/{start,callback}.
import "server-only";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { db, t } from "@/db";
import { audit, requireTool } from "./auth";
import { encrypt, randomToken, sign, verify } from "./crypto";
import { startFeed } from "./webmail/box";
import { authUrl, exchangeCode, forgetToken, type OAuthProvider } from "./mail/oauth";
import { getSettings } from "./settings";
import { isAdmin } from "./scope";

export async function startOAuth(p: OAuthProvider, hint?: string | null) {
  // connecting a mailbox is part of the outreach tools (and needs two-step sign-in when the workspace requires it)
  const user = await requireTool("outreach");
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
  // connecting a mailbox is part of the outreach tools (and needs two-step sign-in when the workspace requires it)
  const user = await requireTool("outreach");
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
    // a mailbox belongs to the user who added it: someone else may not take it over by signing in to the same account
    // (an admin may reconnect anyone's mailbox; it stays its owner's)
    if (existing.ownerId && existing.ownerId !== user.id && !isAdmin(user)) fail(`${acct.email} is already connected by another user of this workspace. Ask them or an admin to remove it first.`);
    if (existing.provider !== p) fail(`${acct.email} is already added as a ${existing.provider.toUpperCase()} mailbox. Delete that one first.`);
    await db.update(t.mailboxes).set({
      secretEnc: encrypt(acct.refreshToken), status: "active", lastError: null,
      ...(existing.ownerId ? {} : { ownerId: user.id }),
    }).where(sql`${t.mailboxes.id} = ${existing.id}`);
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
  // all its mail comes in from here on; the engine and the open inbox read it
  await startFeed({ id, ownerId: existing?.ownerId ?? user.id, provider: p, imapHost: null }, acct.write).catch((e) => console.error("[all mail] could not start", e));
  await audit(user.id, "mailbox.oauth-connect", { email: acct.email, provider: p });
  redirect(`/mailboxes/${id}?connected=1`);
}
