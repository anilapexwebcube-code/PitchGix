// Classifies inbox mail as reply / auto-reply / bounce. Pure functions - easy to test.
import type { InboundMail } from "./mail/types";

const BOUNCE_FROM = /^(mailer-daemon|postmaster|mail-daemon|mailerdaemon|bounce|bounces|noreply-dmarc)@/i;
const BOUNCE_SUBJECT = /(undeliver|delivery status notification|failure notice|returned mail|delivery has failed|mail delivery failed|delivery failure|message not delivered|could not be delivered|non remis|unzustellbar)/i;
const AUTO_SUBJECT = /^(auto(matic)?[ -]?(reply|response)|out of (the )?office|autoreply|away from|on leave|vacation|abwesenheit|automatische antwort|réponse automatique|respuesta automática)/i;

export function looksLikeBounce(m: InboundMail): boolean {
  const ct = m.headers["content-type"] || "";
  return /multipart\/report/i.test(ct) && /delivery-status/i.test(ct)
    || BOUNCE_FROM.test(m.fromEmail)
    || (!!m.headers["x-failed-recipients"])
    || (BOUNCE_SUBJECT.test(m.subject) && /daemon|postmaster|system|admin/i.test(m.fromEmail + " " + m.fromName));
}

export function looksLikeAutoReply(m: InboundMail): boolean {
  const auto = (m.headers["auto-submitted"] || "").toLowerCase();
  if (auto && auto !== "no") return true;
  if (m.headers["x-autoreply"] || m.headers["x-autorespond"]) return true;
  if (/auto_reply|auto-reply/i.test(m.headers["precedence"] || "")) return true;
  return AUTO_SUBJECT.test(m.subject.replace(/^(re|aw|fw|fwd):\s*/i, ""));
}

const UNSUB = /^\W*(please\s+)?(unsubscribe|unsubcribe|remove\s+(me|us|my\s+(e-?mail|address))|take\s+(me|us)\s+off|opt[\s-]?out|stop\s+(e-?mailing|sending|contacting)|do\s+not\s+(e-?mail|contact)|don'?t\s+(e-?mail|contact))\b/i;

/** The reply asks to stop: subject "unsubscribe" (mailto header) or a first line like "please remove me". */
export function looksLikeUnsubscribe(m: InboundMail): boolean {
  const subject = m.subject.replace(/^((re|aw|fw|fwd):\s*)+/i, "").trim();
  if (/^(unsubscribe|remove|remove me|stop|opt[\s-]?out)$/i.test(subject)) return true;
  const firstLine = (m.snippet || m.bodyText).trim().split(/\r?\n|(?<=[.!?])\s/)[0] || "";
  return UNSUB.test(firstLine);
}

export type BounceInfo = { hard: boolean; status: string | null; recipients: string[]; messageIds: string[]; reason: string };

/** Reads the status code, failed recipients and original Message-ID from a bounce report. */
export function parseBounce(m: InboundMail): BounceInfo {
  const body = m.bodyText || "";
  const statuses = [...body.matchAll(/^\s*Status:\s*([245]\.\d{1,3}\.\d{1,3})/gim)].map((x) => x[1]);
  const smtpCodes = [...body.matchAll(/\b([45])\d\d[ -]([245]\.\d{1,3}\.\d{1,3})/g)].map((x) => x[2]);
  const status = statuses[0] || smtpCodes[0] || null;
  const recipients = new Set<string>();
  for (const x of body.matchAll(/^\s*(?:Final|Original)-Recipient:\s*(?:rfc822;)?\s*<?([^\s<>;]+@[^\s<>;]+)>?/gim)) recipients.add(x[1].toLowerCase());
  for (const x of (m.headers["x-failed-recipients"] || "").split(/[,\s]+/)) if (x.includes("@")) recipients.add(x.toLowerCase());
  const messageIds = [...new Set([...m.inReplyTo, ...(body.match(/<[^<>\s]+@[^<>\s]+>/g) || [])])];
  // 4.x.x = temporary (mailbox full, greylisting); 5.x.x or no code at all = permanent
  const hard = status ? status.startsWith("5") : true;
  const reason = status
    ? `${hard ? "Hard" : "Soft"} bounce, status ${status}`
    : "Bounce notice without a status code - treated as permanent";
  return { hard, status, recipients: [...recipients], messageIds, reason };
}
