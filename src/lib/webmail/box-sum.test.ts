import test from "node:test";
import assert from "node:assert/strict";
import { sumUp, type SumMail } from "./box-sum";

const mail = (n: number, o: Partial<SumMail> = {}): SumMail => ({ out: false, fromName: "Ann Lee", fromEmail: "ann@x.com", to: "me@x.com", subject: `S${n}`, snippet: `text ${n}`, at: new Date(2026, 0, n), labels: ["INBOX", "UNREAD"], files: false, ...o });

test("one email from one person", () => {
  const s = sumUp([mail(1)]);
  assert.deepEqual([s.who, s.email, s.subject, s.n, s.unread, s.inbox, s.got, s.answered, s.category], ["Ann Lee", "ann@x.com", "S1", 1, 1, true, true, false, "primary"]);
});
test("an answered conversation names everyone and keeps the first subject", () => {
  const s = sumUp([mail(2, { out: true, fromEmail: "me@x.com", labels: ["SENT"], subject: "Re: S1" }), mail(1, { labels: ["INBOX"] })]);
  assert.deepEqual([s.who, s.subject, s.snippet, s.answered, s.unread], ["Ann, me", "S1", "text 2", true, 0]);
});
test("only sent: shows who it went to", () => {
  const s = sumUp([mail(1, { out: true, to: '"Bob Ray" <bob@y.com>, c@z.com', labels: ["SENT"] })]);
  assert.deepEqual([s.who, s.email, s.got, s.inbox], ["Bob Ray, c@z.com", "bob@y.com", false, false]);
});
test("a deleted email does not hide the rest, a fully deleted or spam conversation leaves", () => {
  assert.deepEqual([sumUp([mail(1), mail(2, { labels: ["TRASH"] })])].map((s) => [s.n, s.trash, s.snippet]), [[1, false, "text 1"]]);
  assert.equal(sumUp([mail(1, { labels: ["TRASH"] })]).trash, true);
  const spam = sumUp([mail(1, { labels: ["SPAM", "UNREAD"] })]);
  assert.deepEqual([spam.spam, spam.trash, spam.inbox], [true, false, false]);
});
test("Gmail's categories", () => {
  const of = (l: string) => sumUp([mail(1, { labels: ["INBOX", l] })]).category;
  assert.deepEqual([of("CATEGORY_PROMOTIONS"), of("CATEGORY_SOCIAL"), of("CATEGORY_UPDATES"), of("CATEGORY_FORUMS"), of("CATEGORY_PERSONAL")], ["promotions", "social", "updates", "updates", "primary"]);
});
