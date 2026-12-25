// What a list shows of one Gmail conversation, worked out from its emails. Pure: used by the reader and the tests.
import { parseRecipients } from "../recipients";

export type SumMail = { out: boolean; fromName: string; fromEmail: string; to: string; subject: string; snippet: string; at: Date; labels: string[]; files: boolean };
export type Category = "primary" | "promotions" | "social" | "updates";

const categoryOf = (labels: string[]): Category =>
  labels.includes("CATEGORY_PROMOTIONS") ? "promotions" : labels.includes("CATEGORY_SOCIAL") ? "social" : labels.includes("CATEGORY_UPDATES") || labels.includes("CATEGORY_FORUMS") ? "updates" : "primary";

export function sumUp(mails: SumMail[]) {
  const all = [...mails].sort((a, b) => a.at.getTime() - b.at.getTime());
  const has = (m: SumMail, l: string) => m.labels.includes(l);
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
    n: shown.length, unread: theirs.filter((m) => has(m, "UNREAD")).length, lastAt: last.at, sentAt: mine.at(-1)?.at ?? null,
    got: theirs.length > 0, answered: !!lastIn && !!mine.length && mine[mine.length - 1].at > lastIn.at,
    inbox, starred: shown.some((m) => has(m, "STARRED")), important: shown.some((m) => has(m, "IMPORTANT")),
    spam: !here.length && all.some((m) => has(m, "SPAM")), trash: !here.length && !all.some((m) => has(m, "SPAM")), files: shown.some((m) => m.files),
  };
}
