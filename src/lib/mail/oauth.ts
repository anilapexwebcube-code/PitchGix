// OAuth for Google (Gmail API) and Microsoft (Graph). Client id / secret come from Settings.
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { decrypt, encrypt } from "../crypto";
import { env } from "../env";
import { getSettings } from "../settings";
import { MailboxAuthError, type Mailbox } from "./types";

export type OAuthProvider = "gmail" | "microsoft";

const GMAIL_MODIFY = "https://www.googleapis.com/auth/gmail.modify";
export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
  GMAIL_MODIFY, // archive, star, spam, trash and labels are done in Gmail too
];
export const MICROSOFT_SCOPES = ["offline_access", "User.Read", "Mail.Send", "Mail.ReadWrite"];

export const redirectUri = (p: OAuthProvider) => `${env.appUrl}/api/oauth/${p === "gmail" ? "google" : "microsoft"}/callback`;

async function clientFor(p: OAuthProvider) {
  const s = await getSettings();
  if (p === "gmail") {
    if (!s.googleClientId || !s.googleClientSecretEnc) throw new Error("Google OAuth client is not set up in Settings.");
    return { id: s.googleClientId, secret: decrypt(s.googleClientSecretEnc), tenant: "" };
  }
  if (!s.microsoftClientId || !s.microsoftClientSecretEnc) throw new Error("Microsoft OAuth app is not set up in Settings.");
  return { id: s.microsoftClientId, secret: decrypt(s.microsoftClientSecretEnc), tenant: s.microsoftTenant || "common" };
}

export async function authUrl(p: OAuthProvider, state: string, loginHint?: string) {
  const c = await clientFor(p);
  if (p === "gmail") {
    const q = new URLSearchParams({
      client_id: c.id, redirect_uri: redirectUri(p), response_type: "code", scope: GOOGLE_SCOPES.join(" "),
      access_type: "offline", prompt: "consent", include_granted_scopes: "true", state,
    });
    if (loginHint) q.set("login_hint", loginHint);
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
  }
  const q = new URLSearchParams({
    client_id: c.id, redirect_uri: redirectUri(p), response_type: "code", response_mode: "query",
    scope: MICROSOFT_SCOPES.join(" "), prompt: "select_account", state,
  });
  if (loginHint) q.set("login_hint", loginHint);
  return `https://login.microsoftonline.com/${encodeURIComponent(c.tenant)}/oauth2/v2.0/authorize?${q}`;
}

type TokenResponse = { access_token: string; refresh_token?: string; expires_in: number; scope?: string; error?: string; error_description?: string };

async function tokenRequest(p: OAuthProvider, body: Record<string, string>): Promise<TokenResponse> {
  const c = await clientFor(p);
  const url = p === "gmail"
    ? "https://oauth2.googleapis.com/token"
    : `https://login.microsoftonline.com/${encodeURIComponent(c.tenant)}/oauth2/v2.0/token`;
  const params = new URLSearchParams({ client_id: c.id, client_secret: c.secret, ...body });
  if (p === "microsoft") params.set("scope", MICROSOFT_SCOPES.join(" "));
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: params });
  const json = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok || !json.access_token) {
    const msg = `${json.error || res.status}: ${json.error_description || "token request failed"}`;
    if (json.error === "invalid_grant" || json.error === "invalid_client" || res.status === 400 || res.status === 401) throw new MailboxAuthError(msg);
    throw new Error(msg);
  }
  return json;
}

export async function exchangeCode(p: OAuthProvider, code: string) {
  const tok = await tokenRequest(p, { grant_type: "authorization_code", code, redirect_uri: redirectUri(p) });
  if (!tok.refresh_token) throw new Error("The provider did not return a refresh token. Remove the app's access from your account and connect again.");
  // which address did the user sign in with?
  let email = "";
  let name = "";
  if (p === "gmail") {
    const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: { Authorization: `Bearer ${tok.access_token}` } });
    const j = (await r.json()) as { emailAddress?: string };
    email = j.emailAddress || "";
  } else {
    const r = await fetch("https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName,displayName", { headers: { Authorization: `Bearer ${tok.access_token}` } });
    const j = (await r.json()) as { mail?: string; userPrincipalName?: string; displayName?: string };
    email = j.mail || j.userPrincipalName || "";
    name = j.displayName || "";
  }
  if (!email) throw new Error("Could not read the account's email address.");
  return { email: email.toLowerCase(), name, refreshToken: tok.refresh_token, /** the mailbox may be changed from here */ write: p === "microsoft" || !!tok.scope?.split(" ").includes(GMAIL_MODIFY) };
}

const cache = new Map<string, { token: string; until: number }>();

/** A valid access token for a Gmail / Microsoft mailbox (refreshed and, for Microsoft, rotated when needed). */
export async function accessToken(mb: Mailbox): Promise<string> {
  const hit = cache.get(mb.id);
  if (hit && hit.until > Date.now() + 60_000) return hit.token;
  if (!mb.secretEnc) throw new MailboxAuthError("Mailbox is not connected - reconnect it.");
  const p = mb.provider as OAuthProvider;
  const tok = await tokenRequest(p, { grant_type: "refresh_token", refresh_token: decrypt(mb.secretEnc) });
  cache.set(mb.id, { token: tok.access_token, until: Date.now() + tok.expires_in * 1000 });
  if (tok.refresh_token) {
    const enc = encrypt(tok.refresh_token);
    await db.update(t.mailboxes).set({ secretEnc: enc }).where(eq(t.mailboxes.id, mb.id));
    mb.secretEnc = enc;
  }
  return tok.access_token;
}

export const forgetToken = (mailboxId: string) => cache.delete(mailboxId);
