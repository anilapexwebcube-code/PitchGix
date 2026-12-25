import test from "node:test";
import assert from "node:assert/strict";
import { difference, labelsAfter, nearestColor, sumUp, type SumMail } from "./box-sum";
import { LABEL_LOOK } from "./shared";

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
test("a draft is no part of the conversation", () => {
  const d = mail(3, { out: true, labels: ["DRAFT"] });
  assert.deepEqual([sumUp([mail(1), d])].map((x) => [x.n, x.snippet, x.answered]), [[1, "text 1", false]]);
  assert.equal(sumUp([d]).n, 0);
  assert.equal(sumUp([mail(3, { out: true, labels: ["DRAFT", "TRASH"] })]).trash, true);
});
test("what an action does to one email", () => {
  const now = ["INBOX", "UNREAD", "Label_1"];
  assert.deepEqual(labelsAfter(now, "read", true), ["INBOX", "Label_1"]);
  assert.deepEqual(labelsAfter(["INBOX"], "star", false), ["INBOX"], "only the newest gets the star");
  assert.deepEqual(labelsAfter(now, "trash", false), ["UNREAD", "Label_1", "TRASH"]);
  assert.deepEqual(labelsAfter(["box:Clients", "UNREAD"], "spam", true), ["UNREAD", "SPAM"], "it leaves its folder");
  assert.deepEqual([labelsAfter(["TRASH"], "restore", true), labelsAfter(["TRASH", "SENT"], "restore", false)], [["INBOX"], ["SENT"]]);
  assert.deepEqual(difference(now, labelsAfter(now, "archive", true)), { add: [], drop: ["INBOX"] });
});
test("Gmail's colours become the nearest one here", () => {
  assert.deepEqual([nearestColor("#076239", LABEL_LOOK), nearestColor("#cc3a21", LABEL_LOOK), nearestColor(undefined, LABEL_LOOK), nearestColor("red", LABEL_LOOK)], ["green", "red", "gray", "gray"]);
});
