import { readSmtpOriginal, sendSmtp, syncImap, verifySmtp } from "./smtp";
import { readGmailOriginal, sendGmail, syncGmail, verifyGmail } from "./gmail";
import { readMicrosoftOriginal, sendMicrosoft, syncMicrosoft, verifyMicrosoft } from "./microsoft";
import type { InboundMail, Mailbox, OutgoingMail, SendResult, SyncResult } from "./types";

export * from "./types";

export function sendMail(mb: Mailbox, m: OutgoingMail): Promise<SendResult> {
  if (mb.provider === "gmail") return sendGmail(mb, m);
  if (mb.provider === "microsoft") return sendMicrosoft(mb, m);
  return sendSmtp(mb, m);
}

/**
 * New inbox messages since `state`. Stops reading after `deadline` (ms epoch) and returns what it has, oldest first,
 * with a state that continues from there next time.
 */
export function syncInbox(mb: Mailbox, state: Record<string, unknown>, wantBody: (m: InboundMail) => boolean, deadline = Infinity): Promise<SyncResult> {
  if (mb.provider === "gmail") return syncGmail(mb, state, wantBody, deadline);
  if (mb.provider === "microsoft") return syncMicrosoft(mb, state, wantBody, deadline);
  return syncImap(mb, state, wantBody, deadline);
}

/** One received email exactly as it arrived (formatting and files), read from the mailbox. Null = it is no longer there. */
export function readOriginal(mb: Mailbox, providerId: string): Promise<Buffer | null> {
  if (mb.provider === "gmail") return readGmailOriginal(mb, providerId);
  if (mb.provider === "microsoft") return readMicrosoftOriginal(mb, providerId);
  return readSmtpOriginal(mb, providerId);
}

export function verifyMailbox(mb: Mailbox): Promise<void> {
  if (mb.provider === "gmail") return verifyGmail(mb);
  if (mb.provider === "microsoft") return verifyMicrosoft(mb);
  return verifySmtp(mb);
}
