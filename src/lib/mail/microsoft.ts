// Outlook.com / Microsoft 365 through Microsoft Graph (OAuth).
// Sending: the full MIME message is saved as a draft, then sent - so our headers (Message-ID,
// In-Reply-To, List-Unsubscribe) travel with it, the same as over SMTP.
import { accessToken, forgetToken } from "./oauth";
import { buildMime, parseIdList } from "./compose";
import {
  MailboxAuthError, RecipientRejectedError, type InboundMail, type Mailbox, type OutgoingMail, type SendResult, type SyncResult,
} from "./types";

export const API = "https://graph.microsoft.com/v1.0";

export async function call(mb: Mailbox, path: string, init?: RequestInit): Promise<Response> {
  const token = await accessToken(mb);
  const res = await fetch(path.startsWith("http") ? path : API + path, {
    ...(init?.method ? {} : { signal: AbortSignal.timeout(20_000) }), // a send is never given up on: it may have gone through
    ...init,
    headers: { Authorization: `Bearer ${token}`, Prefer: 'IdType="ImmutableId"', ...(init?.headers || {}) },
  });
  if (res.ok) return res;
  const body = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
  const msg = `Microsoft Graph ${res.status}: ${body.error?.code || ""} ${body.error?.message || res.statusText}`.trim();
  if (res.status === 401) { forgetToken(mb.id); throw new MailboxAuthError(msg); }
  if (res.status === 403) throw new MailboxAuthError(msg);
  if (/InvalidRecipients|ErrorInvalidRecipients/i.test(msg)) throw new RecipientRejectedError(msg);
  throw new Error(msg);
}

export async function verifyMicrosoft(mb: Mailbox) {
  await call(mb, "/me?$select=mail");
}

export async function sendMicrosoft(mb: Mailbox, m: OutgoingMail): Promise<SendResult> {
  const mime = (await buildMime(m, true)).toString("base64");
  const draftRes = await call(mb, "/me/messages", { method: "POST", headers: { "Content-Type": "text/plain" }, body: mime });
  const draft = (await draftRes.json()) as { id: string; internetMessageId?: string; conversationId?: string };
  await call(mb, `/me/messages/${encodeURIComponent(draft.id)}/send`, { method: "POST", headers: { "Content-Length": "0" } });
  return {
    messageIdHeader: draft.internetMessageId || m.messageId,
    providerMessageId: draft.id,
    threadId: draft.conversationId || null,
  };
}

/** One received email as it arrived, or null when it was deleted. */
export async function readMicrosoftOriginal(mb: Mailbox, id: string): Promise<Buffer | null> {
  try {
    return Buffer.from(await (await call(mb, `/me/messages/${encodeURIComponent(id)}/$value`)).arrayBuffer());
  } catch (e) {
    if (/^Microsoft Graph 404/.test((e as Error).message)) return null;
    throw e;
  }
}

/** Where the email with this Message-ID is: in the junk folder or not. Null: it has not arrived. */
export async function findMicrosoft(mb: Mailbox, messageId: string): Promise<"spam" | "inbox" | null> {
  const q = new URLSearchParams({ $filter: `internetMessageId eq '${messageId.replace(/'/g, "''")}'`, $select: "parentFolderId", $top: "1" });
  const m = ((await (await call(mb, `/me/messages?${q}`)).json()) as { value?: { parentFolderId?: string }[] }).value?.[0];
  if (!m) return null;
  const junk = (await (await call(mb, "/me/mailFolders/junkemail?$select=id")).json()) as { id?: string };
  return m.parentFolderId === junk.id ? "spam" : "inbox";
}

type GraphMsg = {
  id: string; subject?: string; bodyPreview?: string; receivedDateTime: string; conversationId?: string;
  from?: { emailAddress?: { address?: string; name?: string } };
  internetMessageHeaders?: { name: string; value: string }[];
};

/** Each sync goes back this far, for messages that arrived late. */
const OVERLAP_MS = 300_000;

export async function syncMicrosoft(mb: Mailbox, state: Record<string, unknown>, wantBody: (m: InboundMail) => Promise<boolean>, deadline = Infinity): Promise<SyncResult> {
  const since = typeof state.since === "string" ? state.since : new Date(Date.now() - 3 * 86400_000).toISOString();
  const startedAt = new Date().toISOString();
  const q = new URLSearchParams({
    $filter: `receivedDateTime ge ${new Date(new Date(since).getTime() - OVERLAP_MS).toISOString()}`,
    $orderby: "receivedDateTime asc",
    $top: "50",
    $select: "id,subject,bodyPreview,receivedDateTime,conversationId,from,internetMessageHeaders",
  });
  let url = `${API}/me/mailFolders/inbox/messages?${q}`;
  const items: InboundMail[] = [];
  const self = mb.email.toLowerCase();
  let last = new Date(since).getTime() - OVERLAP_MS;
  for (let pages = 0; url && pages < 20 && (!pages || Date.now() < deadline); pages++) {
    const page = (await (await call(mb, url)).json()) as { value: GraphMsg[]; "@odata.nextLink"?: string };
    for (const msg of page.value) {
      last = Math.max(last, new Date(msg.receivedDateTime).getTime());
      const h = Object.fromEntries((msg.internetMessageHeaders || []).map((x) => [x.name.toLowerCase(), x.value]));
      const fromEmail = (msg.from?.emailAddress?.address || "").toLowerCase();
      if (fromEmail === self) continue;
      const item: InboundMail = {
        providerId: msg.id,
        fromEmail,
        fromName: msg.from?.emailAddress?.name || "",
        subject: msg.subject || "",
        snippet: (msg.bodyPreview || "").slice(0, 300),
        receivedAt: new Date(msg.receivedDateTime),
        inReplyTo: [...parseIdList(h["in-reply-to"]), ...parseIdList(h["references"])],
        threadId: msg.conversationId || null,
        headers: h,
        bodyText: "",
      };
      if (await wantBody(item)) {
        const full = (await (await call(mb, `/me/messages/${encodeURIComponent(msg.id)}?$select=body`, {
          headers: { Prefer: 'IdType="ImmutableId", outlook.body-content-type="text"' },
        })).json()) as { body?: { content?: string } };
        item.bodyText = (full.body?.content || "").slice(0, 40_000);
      }
      items.push(item);
    }
    url = page["@odata.nextLink"] || "";
  }
  // Pages left over are read next time: continue at the last message read (plus the overlap the next sync takes off again).
  const next = url ? new Date(Math.min(Date.parse(startedAt), last + OVERLAP_MS)).toISOString() : startedAt;
  return { items, state: { ...state, since: next } };
}
