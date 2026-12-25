// What every kind of mailbox gives the inbox: all its emails, what changed since, and a way to change them there too.
// Labels are Gmail's words for every mailbox: INBOX, UNREAD, STARRED, IMPORTANT, SENT, DRAFT, SPAM, TRASH, CATEGORY_...;
// Label_... = a Gmail label, tag:... = an Outlook category or Gmail label over IMAP, box:... = a folder of the user's own.
import type { FeedState } from "@/db/schema";
import { applyGmail, feedSearch, gmailLabels } from "./gmail-feed";
import { applyImap, feedImap } from "./imap-feed";
import { applyMicrosoft, feedMicrosoft, searchMicrosoft } from "./microsoft-feed";
import type { Mailbox } from "./types";

export type FeedMail = {
  providerId: string; key: string; messageIdHeader: string | null; out: boolean; fromName: string; fromEmail: string; to: string;
  subject: string; snippet: string; at: Date; labels: string[]; files: boolean;
};
/** A label or folder in the mailbox. `color`: "#rrggbb" when it has one. */
export type Remote = { remote: string; name: string; color?: string };

/** What a reader does with what it finds. */
export type Sink = {
  save(mails: FeedMail[]): Promise<void>;
  gone(ids: string[]): Promise<void>;
  /** all ids that are kept, with their labels; only of these ids when they are given */
  kept(ids?: string[]): Promise<Map<string, string[]>>;
  relabel(rows: { providerId: string; labels: string[] }[]): Promise<void>;
  remotes(list: Remote[]): Promise<void>;
};
export type FeedStep = { complete: boolean; fresh: number; total: number };

/** One change the user made: `labels` is how the email looks after it. */
export type Job = { id: number; providerId: string; add: string[]; drop: string[]; labels: string[]; out: boolean };
/** `moved`: emails that have another id now. */
export type Applied = { moved: Map<string, string> };

export const canRead = (mb: Pick<Mailbox, "provider" | "imapHost">) => mb.provider !== "smtp" || !!mb.imapHost;

/** Outlook and IMAP: reads what is new and goes on with older mail. `state` is changed as it goes. Gmail has its own way in webmail/box.ts. */
export const readMore = (mb: Mailbox, state: FeedState, sink: Sink, inTime: () => boolean): Promise<FeedStep> =>
  mb.provider === "microsoft" ? feedMicrosoft(mb, state, sink, inTime) : feedImap(mb, state, sink, inTime);

export const applyJobs = (mb: Mailbox, jobs: Job[]): Promise<Applied> =>
  mb.provider === "gmail" ? applyGmail(mb, jobs) : mb.provider === "microsoft" ? applyMicrosoft(mb, jobs) : applyImap(mb, jobs);

/** Ids of emails the mailbox itself finds, also inside the text. */
export const searchMailbox = (mb: Mailbox, words: string): Promise<string[]> =>
  mb.provider === "gmail" ? feedSearch(mb, words) : mb.provider === "microsoft" ? searchMicrosoft(mb, words) : Promise.resolve([]);

export { gmailLabels };

/** Where an email belongs after a change, for mailboxes with folders. Null: the archive. */
export function placeOf(j: Pick<Job, "labels" | "out">): string | null {
  const has = (l: string) => j.labels.includes(l);
  if (has("TRASH")) return "TRASH";
  if (has("SPAM")) return "SPAM";
  return j.labels.find((l) => l.startsWith("box:")) ?? (has("INBOX") ? "INBOX" : j.out ? "SENT" : null);
}
export const isMove = (j: Pick<Job, "add" | "drop">) => [...j.add, ...j.drop].some((l) => l === "INBOX" || l === "SPAM" || l === "TRASH" || l.startsWith("box:"));
