// Support tickets: the words and rules that the forms, the server and the database share.
import type { RichDoc } from "@/components/support/rich-text";

export const STATUSES = ["open", "in_progress", "resolved", "closed"] as const;
export type Status = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<Status, string> = { open: "Open", in_progress: "In progress", resolved: "Resolved", closed: "Closed" };

export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABEL: Record<Priority, string> = { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" };

/** What a ticket is about, by the parts of PitchGix. "Other" stays last: it is for everything the list does not name. */
export const ISSUE_TYPES = ["campaigns", "delivery", "mailboxes", "contacts", "inbox", "gmb", "links", "reports", "account", "feature", "other"] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];
export const ISSUE_LABEL: Record<IssueType, string> = {
  campaigns: "Email campaigns", delivery: "Email delivery or spam", mailboxes: "Mailbox connection", contacts: "Contacts, lists and import", inbox: "Inbox and replies",
  gmb: "GMB tools", links: "Link building", reports: "Reports and downloads", account: "Account, login and team", feature: "Feature request", other: "Other",
};

export const SUBJECT_MAX = 120, BODY_MAX = 5000;
export const MAX_FILES = 5, MAX_MB = 5, FILE_MAX = MAX_MB * 1024 * 1024;
/** Files go up in parts of this size: the hosting takes requests of up to about 4.5 MB. */
export const PART_BYTES = 3 * 1024 * 1024;
/** The files a ticket takes. No SVG or HTML: opened from here they could run a script inside the app. */
export const FILE_TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", pdf: "application/pdf", txt: "text/plain", csv: "text/csv",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
/** The type by the file's ending. null = not accepted. */
export const fileType = (name: string): string | null => {
  const end = name.split(".").pop()?.toLowerCase() ?? "";
  return Object.hasOwn(FILE_TYPES, end) ? FILE_TYPES[end] : null;
};

/** `url`: where the file opens. `file`: only while it waits to be sent with a new ticket. */
export type Attachment = { id: string; name: string; size: number; type: string; url: string; file?: File };
export type Person = { name: string; email: string };
export type Ticket = {
  id: number; subject: string; body: RichDoc; files: Attachment[]; status: Status; priority: Priority; issue: IssueType;
  /** null = the signed-in user */
  customer: Person | null;
  openedAt: string; updatedAt: string;
};
