import type { t } from "@/db";

export type Mailbox = typeof t.mailboxes.$inferSelect;

export type OutgoingMail = {
  from: { name: string; email: string };
  to: { name?: string; email: string };
  /** More people in To, after the first. Like the copies and the files, only an email written by hand has them. */
  alsoTo?: { name?: string; email: string }[];
  cc?: { name?: string; email: string }[];
  bcc?: { name?: string; email: string }[];
  /** `cid`: a picture inside the message (<img src="cid:...">). */
  files?: { name: string; mime: string; data: Buffer; cid?: string }[];
  replyTo?: string | null;
  subject: string;
  html: string;
  text: string;
  messageId: string;            // "<uuid@domain>"
  inReplyTo?: string | null;
  references?: string[];
  headers: Record<string, string>;
  threadId?: string | null;     // Gmail thread of the earlier step
};

export type SendResult = {
  messageIdHeader: string;
  providerMessageId?: string | null;
  threadId?: string | null;
  /** Addresses the mail server refused although the email went out to the others (SMTP only). */
  refused?: string[];
};

export type InboundMail = {
  providerId: string;
  fromEmail: string;
  fromName: string;
  subject: string;
  snippet: string;
  receivedAt: Date;
  inReplyTo: string[];          // In-Reply-To + References message ids
  threadId?: string | null;
  headers: Record<string, string>; // lower-case header names
  bodyText: string;             // only filled for bounce-looking mail
};

export type SyncResult = { items: InboundMail[]; state: Record<string, unknown> };

/** Thrown when a recipient address is rejected outright (hard bounce at send time). */
export class RecipientRejectedError extends Error {}
/** Thrown when the mailbox itself cannot send until someone fixes it (bad password, revoked token, sender refused). */
export class MailboxAuthError extends Error {}
/** Thrown when the mailbox cannot send for now (sending limit reached): nothing is wrong with the recipient. */
export class MailboxLimitError extends Error {}
