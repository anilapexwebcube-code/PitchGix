// What a list shows of one conversation of a mailbox, worked out from its emails, and what an action does to one email. Pure.
import { parseRecipients } from "../recipients";
import type { ThreadAct } from "./shared";

export type SumMail = { out: boolean; fromName: string; fromEmail: string; to: string; subject: string; snippet: string; at: Date; labels: string[]; files: boolean };
export type Category = "primary" | "promotions" | "social" | "updates";

const categoryOf = (labels: string[]): Category =>
  labels.includes("CATEGORY_PROMOTIONS") ? "promotions" : labels.includes("CATEGORY_SOCIAL") ? "social" : labels.includes("CATEGORY_UPDATES") || labels.includes("CATEGORY_FORUMS") ? "updates" : "primary";

const has = (m: Pick<SumMail, "labels">, l: string) => m.labels.includes(l);
/** An email that is still being written is no part of the conversation: it is listed under Drafts. */
const unsent = (m: SumMail) => has(m, "DRAFT") && !has(m, "TRASH");

export function sumUp(mails: SumMail[]) {
  const ready = mails.filter((m) => !unsent(m)), all = [...(ready.length ? ready : mails)].sort((a, b) => a.at.getTime() - b.at.getTime());
  const here = all.filter((m) => !has(m, "SPAM") && !has(m, "TRASH")), shown = here.length ? here : all;
  const last = shown[shown.length - 1], theirs = shown.filter((m) => !m.out), mine = shown.filter((m) => m.out), lastIn = theirs.at(-1);
  const inbox = here.some((m) => has(m, "INBOX"));
  const people = [...new Map(shown.map((m) => (m.out ? ["me", "me"] : [m.fromEmail, m.fromName || m.fromEmail]) as [string, string])).values()];
  const to = theirs.length ? [] : parseRecipients(last.to).people;
  const short = (s: string) => (s.includes("@") ? s.split("@")[0] : s.split(/[\s,]/)[0] || s);
  return {
    who: (!theirs.length ? to.map((p) => p.name || p.email).slice(0, 3).join(", ") : people.length === 1 ? people[0] : (people.length > 3 ? [people[0], ...people.slice(-2)] : people).map(short).join(", ")).slice(0, 200),
    email: (lastIn?.fromEmail ?? to[0]?.email ?? "").slice(0, 320),
    subject: shown[0].subject || last.subject, snippet: last.snippet,
    category: categoryOf((lastIn ?? last).labels),
    n: ready.length ? shown.length : 0, unread: theirs.filter((m) => has(m, "UNREAD")).length, lastAt: last.at, sentAt: mine.at(-1)?.at ?? null,
    got: theirs.length > 0, answered: !!lastIn && !!mine.length && mine[mine.length - 1].at > lastIn.at,
    inbox, starred: shown.some((m) => has(m, "STARRED")), important: shown.some((m) => has(m, "IMPORTANT")),
    spam: !here.length && all.some((m) => has(m, "SPAM")), trash: !here.length && !all.some((m) => has(m, "SPAM")), files: shown.some((m) => m.files),
  };
}

/** The labels of an email after an action. `newest`: it is the last one they wrote, which stands for the conversation. */
export function labelsAfter(labels: string[], act: ThreadAct, newest: boolean): string[] {
  const own = labels.filter((l) => l.startsWith("box:"));
  const but = (drop: string[], add?: string) => [...labels.filter((l) => !drop.includes(l) && l !== add), ...(add ? [add] : [])];
  switch (act) {
    case "read": return but(["UNREAD"]);
    case "unread": return newest ? but([], "UNREAD") : labels;
    case "star": return newest ? but([], "STARRED") : labels;
    case "unstar": return but(["STARRED"]);
    case "important": return newest ? but([], "IMPORTANT") : labels;
    case "notimportant": return but(["IMPORTANT"]);
    case "archive": return but(["INBOX"]);
    case "trash": return but(["INBOX", "SPAM", ...own], "TRASH");
    case "spam": return but(["INBOX", "TRASH", ...own], "SPAM");
    default: return newest ? but(["SPAM", "TRASH", ...own], "INBOX") : but(["SPAM", "TRASH"]); // back in the inbox
  }
}
export const difference = (before: string[], after: string[]) => ({ add: after.filter((l) => !before.includes(l)), drop: before.filter((l) => !after.includes(l)) });

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** The label colour here that looks most like the one in the mailbox. */
export function nearestColor(hex: string | undefined, looks: Record<string, { bg: string }>): string {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return "gray";
  const a = rgb(hex), far = (b: string) => rgb(b).reduce((n, x, i) => n + (x - a[i]) ** 2, 0);
  return Object.entries(looks).sort((x, y) => far(x[1].bg) - far(y[1].bg))[0][0];
}
