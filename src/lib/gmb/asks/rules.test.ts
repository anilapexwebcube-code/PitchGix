import assert from "node:assert/strict";
import test from "node:test";
import { askMessage, askProblems, dateOrder, firstEmailAt, hoursText, inSendHours, likelySame, nextMorning, pairReviews, parseDay, readCustomer, readRows, readSent, reminderAt, smsLink, waDigits, waLink } from "./rules";

const IST = "Asia/Kolkata"; // 10:00 there = 04:30 UTC
const d = (s: string) => new Date(s);

test("the first email goes out at 10am, after the wait, and never at once for an old job", () => {
  assert.equal(nextMorning(d("2026-12-20T04:00:00Z"), IST).toISOString(), "2026-12-20T04:30:00.000Z");
  assert.equal(nextMorning(d("2026-12-20T04:31:00Z"), IST).toISOString(), "2026-12-21T04:30:00.000Z");
  assert.equal(firstEmailAt("2026-12-20", 3, IST, d("2026-12-20T08:00:00Z")).toISOString(), "2026-12-23T04:30:00.000Z");
  assert.equal(firstEmailAt("2026-12-20", 0, IST, d("2026-12-20T08:00:00Z")).toISOString(), "2026-12-21T04:30:00.000Z", "no wait: the next morning");
  assert.equal(firstEmailAt("2026-01-05", 1, IST, d("2026-12-20T08:00:00Z")).toISOString(), "2026-12-21T04:30:00.000Z", "old job: the next morning");
  assert.equal(reminderAt(d("2026-12-20T06:12:00Z"), 4, IST).toISOString(), "2026-12-24T04:30:00.000Z");
  assert.equal(firstEmailAt("2026-03-07", 1, "America/New_York", d("2026-03-01T00:00:00Z")).toISOString(), "2026-03-08T14:00:00.000Z", "10am on the day the clocks change");
  assert.ok(inSendHours(IST, d("2026-12-20T04:30:00Z")) && !inSendHours(IST, d("2026-12-20T04:29:00Z")) && !inSendHours(IST, d("2026-12-20T14:30:00Z")));
});

test("job dates are read the way people write them", () => {
  for (const [v, want] of [["2026-10-20", "2026-10-20"], ["20/10/2026", "2026-10-20"], ["20.10.26", "2026-10-20"], ["20 Oct 2026", "2026-10-20"], ["Oct 20, 2026", "2026-10-20"], ["2026-10-20T20:00:00Z", "2026-10-21"], ["20/10/2026 14:30", "2026-10-20"]] as const) assert.equal(parseDay(v, "dmy", IST), want, v);
  assert.equal(parseDay("03/04/2026", "dmy", IST), "2026-04-03");
  assert.equal(parseDay("03/04/2026", "mdy", IST), "2026-03-04");
  for (const v of ["soon", "2026-13-40", "31/02/2026", "12"]) assert.equal(parseDay(v, "dmy", IST), null, v);
  assert.equal(dateOrder(["03/04/2026", "03/25/2026"], IST), "mdy", "another line in the file decides");
  assert.equal(dateOrder(["03/04/2026"], "America/New_York"), "mdy");
  assert.equal(dateOrder(["03/04/2026"], IST), "dmy");
});

test("a customer needs a name, a real email and a sensible date", () => {
  const now = d("2026-12-20T08:00:00Z"), read = (x: object) => readCustomer(x, IST, "dmy", now);
  assert.equal(read({ name: "A", email: "a@b.com", phone: "1" }).phone, "");
  assert.equal(read({ name: "A", email: "a@b.com", phone: "+91 98123 45678" }).phone, "+91 98123 45678");
  assert.deepEqual(read({ name: "  Maria\n Garcia ", email: " Maria@Example.com ", phone: 919812345678 }), { name: "Maria Garcia", email: "maria@example.com", phone: "919812345678", jobDate: "2026-12-20", timezone: "", error: "" });
  assert.equal(read({ name: "A", email: "a@b.co", timezone: "Europe/London" }).timezone, "Europe/London");
  assert.equal(read({ name: "A", email: "a@b.co", timezone: "Mars/One" }).timezone, "");
  for (const x of [{ email: "a@b.co" }, { name: "A" }, { name: "A", email: "a@b" }, { name: "A", email: "a@b.co", jobDate: "soon" }, { name: "A", email: "a@b.co", jobDate: "2030-01-01" }, { name: "A", email: "a@b.co", jobDate: "2001-01-01" }]) assert.ok(read(x).error, JSON.stringify(x));
});

test("a file's columns are found by their headings", () => {
  const rows = readRows(["First Name", "Last Name", "E-mail", "Job Date"], [{ "First Name": "Asha", "Last Name": "Verma", "E-mail": "asha@example.com", "Job Date": "19/12/2026" }, { "First Name": "", "Last Name": "", "E-mail": "x@example.com", "Job Date": "" }], IST, d("2026-12-20T08:00:00Z"));
  assert.deepEqual([rows[0].line, rows[0].name, rows[0].jobDate, rows[0].error], [2, "Asha Verma", "2026-12-19", ""]);
  assert.ok(rows[1].error);
  assert.throws(() => readRows(["who", "where"], [], IST), /name the columns/);
});

test("a review is matched on the first name and the last initial", () => {
  for (const [a, b] of [["Maria Garcia", "Maria G."], ["Maria Garcia", "maria garcia"], ["José Núñez", "Jose N"], ["Asha", "asha"], ["Maria Luisa Garcia", "Maria Garcia"], ["आशा वर्मा", "आशा व"]]) assert.ok(likelySame(a, b), `${a} / ${b}`);
  for (const [a, b] of [["Maria Garcia", "Maria"], ["Maria Garcia", "Maria Lopez"], ["Maria Garcia", "Mario Garcia"], ["Asha", "Asha Verma"], ["", "Asha"], ["आशा वर्मा", "आशी वर्मा"]]) assert.ok(!likelySame(a, b), `${a} / ${b}`);
});

test("one review counts for one person, only after they were asked", () => {
  const asked = [{ id: "old", name: "Maria Garcia", first: d("2026-12-01"), last: d("2026-12-01") }, { id: "new", name: "Maria Gomez", first: d("2026-12-05"), last: d("2026-12-09") }];
  const r = (id: string, at: string, exact = true, firstSeen = "2026-12-20") => ({ id, reviewer: "Maria G", at: d(at), exact, firstSeen: d(firstSeen) });
  assert.deepEqual(pairReviews(asked, [r("a", "2026-12-10")]), [{ asked: "new", review: "a" }], "the one asked last");
  assert.deepEqual(pairReviews(asked, [r("b", "2026-12-11"), r("a", "2026-12-10")]), [{ asked: "new", review: "a" }, { asked: "old", review: "b" }]);
  assert.deepEqual(pairReviews(asked, [r("a", "2026-11-30")]), [], "written before asking");
  assert.deepEqual(pairReviews(asked, [r("a", "2027-02-01")]), [], "too long after");
  assert.deepEqual(pairReviews([asked[0]], [r("a", "2026-12-03", false, "2026-11-20")]), [], "a rounded date of a review that was already there");
  assert.equal(pairReviews([asked[0]], [r("a", "2026-12-03", false, "2026-12-04")]).length, 1);
});

test("a personal line may not break Google's rules", () => {
  for (const s of ["", "It was a pleasure fitting your new boiler on Tuesday.", "Feel free to answer this email if anything is not right.", "Thank you for visiting our clinic!"]) assert.ok(askProblems(s).ok, s);
  for (const s of ["Get 10% off your next visit for a review", "A small gift is waiting for you", "Please leave us a 5 star review", "We would love a great review", "If you are not happy, call us first", "Please mention our technician Ravi in the review", "Call 98123 45678", "See www.example.com"]) assert.ok(!askProblems(s).ok, s);
  assert.equal(askProblems("If you enjoyed your stay, tell us.").warnings.length, 1);
});

test("messages, links and times in words", () => {
  const text = askMessage("Asha Verma", "Apex", "https://g.page/x");
  assert.match(text, /^Hi Asha, thanks for choosing Apex!.*https:\/\/g\.page\/x$/);
  assert.match(askMessage("", "", "L"), /^Hi, thanks for choosing us!/);
  assert.equal(waDigits("+91 98123-45678"), "919812345678");
  assert.equal(waDigits("123"), "");
  assert.equal(waLink("", "a b"), "https://wa.me/?text=a%20b");
  assert.equal(smsLink("+91 98123 45678", "a&b"), "sms:+919812345678?&body=a%26b");
  assert.deepEqual([hoursText(null), hoursText(0.4), hoursText(1), hoursText(30), hoursText(50)], ["–", "Under an hour", "1 hour", "30 hours", "2 days"]);
});

test("customers sent by other tools: any way of naming the fields, and dates in the business's own order", () => {
  const now = d("2026-12-20T08:00:00Z"), send = (b: Record<string, unknown>, tz = IST) => readSent(b, tz, now);
  assert.deepEqual(send({ first_name: "Om", last_name: "Das", "Email Address": "OM@b.com", phone_number: 919812345678, job_done_at: "2026-12-19", extra: { a: 1 } }), { name: "Om Das", email: "om@b.com", phone: "919812345678", jobDate: "2026-12-19", timezone: "", error: "" });
  assert.equal(send({ name: "A", email: "a@b.com", jobDoneAt: "05/12/2026" }).jobDate, "2026-12-05");
  assert.equal(send({ name: "A", email: "a@b.com", jobDoneAt: "12/05/2026" }, "America/New_York").jobDate, "2026-12-05");
  assert.equal(send({ name: "A", email: "a@b.com", jobDoneAt: "12/19/2026 10:30 AM" }).jobDate, "2026-12-19");
  assert.equal(send({ name: "A", email: "a@b.com" }).jobDate, "2026-12-20");
  assert.equal(send({ email: "a@b.com" }).error, "The name is missing.");
});
