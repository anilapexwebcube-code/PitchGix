// Get reviews: the shapes the server and the pages share. No server code.

/** How a customer came onto the list. */
export type CustomerSource = "manual" | "csv" | "hook";
/** new = not emailed yet (waiting or scheduled); the last three are final. */
export type CustomerStatus = "new" | "asked" | "reminded" | "reviewed" | "unsubscribed" | "bounced";
export type AskChannel = "email" | "sms" | "whatsapp";

/** Emails a day per business: the default and the most a user may set. */
export const DAILY_DEFAULT = 50;
export const DAILY_MAX = 200;
export const IMPORT_MAX = 5000;
/** Rows sent to the server in one go while checking or importing a file. */
export const IMPORT_CHUNK = 1000;
/** Automatic emails go out from 10 in the morning to 8 in the evening, in the business's (or the customer's) time zone. */
export const SEND_HOUR = 10;
export const LAST_HOUR = 20;
/** Nobody is asked by email twice within this many days (the one reminder aside). */
export const ASK_AGAIN_DAYS = 30;
/** A review counts as "likely" from a customer who was asked at most this many days before it. */
export const MATCH_DAYS = 30;
export const WAIT_DAYS = [0, 1, 2, 3, 5, 7, 14];
export const CUSTOMERS_PAGE = 50;
export const LOG_SIZE = 50;
/** Faces on the request page: this rating and lower also offers a private note, next to the same Google link. */
export const NOTE_FROM = 3;

export type AskSettings = {
  waitDays: number; reminder: boolean; reminderDays: number; dailyCap: number; timezone: string; logoUrl: string; replyTo: string; mailboxId: string | null;
};
export type CustomerItem = {
  id: string; name: string; email: string; phone: string; source: CustomerSource; status: CustomerStatus; jobDate: string | null; timezone: string;
  nextAt: string | null; askedAt: string | null; remindedAt: string | null; reviewer: string; reviewedAt: string | null; error: string; createdAt: string;
};
export type RequestItem = {
  id: string; channel: AskChannel; reminder: boolean; auto: boolean; name: string; to: string; status: "sending" | "sent" | "failed"; error: string; at: string; reviewer: string; reviewedAt: string | null;
};
export type NoteItem = { id: string; rating: number; name: string; contact: string; note: string; read: boolean; at: string };

export const GROUPS = [
  { key: "all", label: "All" }, { key: "waiting", label: "Waiting" }, { key: "scheduled", label: "Scheduled" },
  { key: "asked", label: "Asked" }, { key: "reviewed", label: "Likely reviewed" }, { key: "stopped", label: "Stopped" },
] as const;
export type Group = (typeof GROUPS)[number]["key"];
export const groupOf = (v: unknown): Group => GROUPS.find((g) => g.key === v)?.key ?? "all";
export type GroupCounts = Record<Group, number>;
export type AskStats = { asked: number; likely: number; month: number; medianHours: number | null; today: number };

/** One line of a file, or one customer typed in, after it was tidied up. `error` = it cannot be added. */
export type CustomerInput = { name: string; email: string; phone: string; jobDate: string; timezone: string };
export type FileRow = CustomerInput & { line: number; error: string };
