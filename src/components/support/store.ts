// Support tickets, phase 1: sample tickets kept in the browser's memory. Nothing is sent to a server or saved.
// The user and the admin panel read the same list, and every open tab of this browser shares it live (`connect`).
// Phase 2 replaces the two actions at the bottom with server calls and `connect` with the server's own live updates;
// the components only read useTickets, so they stay as they are.
import { useSyncExternalStore } from "react";
import { plain, type RichDoc } from "./rich-text";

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

/** `url`: a blob address of a file picked in this tab. The sample files have none, so they only show their name. */
export type Attachment = { id: string; name: string; size: number; type: string; url?: string };
export type Person = { name: string; email: string };
export type Ticket = {
  id: number; subject: string; body: RichDoc; files: Attachment[]; status: Status; priority: Priority; issue: IssueType;
  /** null = the signed-in user */
  customer: Person | null;
  openedAt: string; updatedAt: string;
};

let seq = 0;
const file = (name: string, kb: number, type: string): Attachment => ({ id: `f${++seq}`, name, size: kb * 1024, type });

const SAMPLES: Ticket[] = [
  {
    id: 1048, subject: "Campaign is paused and will not start again", status: "in_progress", priority: "high", issue: "campaigns",
    customer: null, openedAt: "2026-12-25T05:10:00Z", updatedAt: "2026-12-25T06:02:00Z", files: [file("campaign-paused.png", 412, "image/png")],
    body: plain("My campaign paused itself last night. When I press Start it goes back to paused after a few seconds."),
  },
  {
    id: 1047, subject: "Emails are landing in spam since Monday", status: "open", priority: "urgent", issue: "delivery",
    customer: { name: "Nina Costa", email: "nina@example.com" }, openedAt: "2026-12-25T03:45:00Z", updatedAt: "2026-12-25T03:45:00Z", files: [file("message-headers.txt", 6, "text/plain")],
    body: plain("Three contacts told me my emails went to spam. It started on Monday and nothing changed on my side. The headers of one of them are attached."),
  },
  {
    id: 1045, subject: "Two citations show the old phone number", status: "open", priority: "medium", issue: "links",
    customer: null, openedAt: "2026-12-24T11:20:00Z", updatedAt: "2026-12-24T11:20:00Z", files: [file("citations-to-fix.xlsx", 38, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")],
    body: plain("The client moved to a new number this month. Two of the published citations still have the old one. The list is attached."),
  },
  {
    id: 1044, subject: "Import skipped 40 contacts", status: "in_progress", priority: "medium", issue: "contacts",
    customer: { name: "Daniel Okafor", email: "daniel@example.com" }, openedAt: "2026-12-23T14:05:00Z", updatedAt: "2026-12-23T15:12:00Z", files: [file("contacts.csv", 22, "text/csv")],
    body: plain("I imported 300 contacts and only 260 arrived. Where did the others go?"),
  },
  {
    id: 1041, subject: "Report for the client has the wrong logo", status: "resolved", priority: "low", issue: "reports",
    customer: { name: "Mei Tanaka", email: "mei@example.com" }, openedAt: "2026-12-20T10:30:00Z", updatedAt: "2026-12-20T11:45:00Z", files: [],
    body: plain("The shared report still shows our old logo."),
  },
  {
    id: 1039, subject: "How do I add a teammate to my team?", status: "resolved", priority: "low", issue: "account",
    customer: null, openedAt: "2026-12-18T09:00:00Z", updatedAt: "2026-12-18T09:43:00Z", files: [],
    body: plain("I would like a colleague to see our campaigns too. Where do I add them?"),
  },
  {
    id: 1032, subject: "Can the weekly report go to two addresses?", status: "closed", priority: "low", issue: "reports",
    customer: null, openedAt: "2026-12-10T08:15:00Z", updatedAt: "2026-12-12T09:00:00Z", files: [],
    body: plain("I want my manager to get the weekly report too. Is that possible?"),
  },
];

let tickets = SAMPLES;
const listeners = new Set<() => void>();
const show = (next: Ticket[]) => { tickets = next; listeners.forEach((fn) => fn()); };

let channel: BroadcastChannel | null = null;
/** Joins the other open tabs: each change is passed on at once, and a tab that opens later asks for what it missed. */
function connect() {
  if (channel || typeof BroadcastChannel === "undefined") return;
  const c = channel = new BroadcastChannel("pgx-support-tickets");
  c.onmessage = ({ data }: MessageEvent<"hello" | Ticket[]>) => {
    if (data !== "hello") show(data);
    else if (tickets !== SAMPLES) c.postMessage(tickets);
  };
  c.postMessage("hello");
}
const subscribe = (fn: () => void) => { connect(); listeners.add(fn); return () => { listeners.delete(fn); }; };
const change = (next: Ticket[]) => { show(next); channel?.postMessage(next); };
const now = () => new Date().toISOString();

/** Every ticket, the newest first. A change of status does not move a ticket. */
export function useTickets(): Ticket[] {
  const all = useSyncExternalStore(subscribe, () => tickets, () => SAMPLES);
  return [...all].sort((a, b) => b.openedAt.localeCompare(a.openedAt));
}

export type NewTicket = Pick<Ticket, "subject" | "body" | "priority" | "issue" | "files">;

/** Opens a ticket for the signed-in user and returns its number. */
export function createTicket(t: NewTicket): number {
  const id = Math.max(...tickets.map((x) => x.id)) + 1, at = now();
  change([...tickets, { ...t, id, status: "open", customer: null, openedAt: at, updatedAt: at }]);
  return id;
}

/** The admin's status control. The priority stays as the ticket was opened with. */
export function setStatus(id: number, status: Status) {
  change(tickets.map((t) => (t.id === id ? { ...t, status, updatedAt: now() } : t)));
}
