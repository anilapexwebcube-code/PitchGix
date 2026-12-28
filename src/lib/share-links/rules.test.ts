import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LINK_KINDS, ON_REPORT_DOMAIN, domainPath, linkEnded, linkPath, readDomainPath, reportHost, slugOf } from "./rules";

const token = "Ab_-".repeat(8);

test("a typed domain becomes a report address", () => {
  for (const s of ["agency.com", "https://www.Agency.com/", "http://agency.com/about?x=1", " www.agency.com ", "report.agency.com", "agency.com."]) assert.equal(reportHost(s), "report.agency.com", s);
  assert.equal(reportHost("reports.agency.com"), "reports.agency.com");
  assert.equal(reportHost("agency.co.uk"), "report.agency.co.uk");
  assert.equal(reportHost("agency.com:8080"), "report.agency.com");
  for (const bad of ["", "agency", "localhost", "report.com", "10.0.0.1", "a b.com", "agency.local", "-x.com", "agency..com", "x.com<script>", `${"a".repeat(70)}.com`]) assert.equal(reportHost(bad), null, bad);
});

test("an address of a report domain leads to the same report as the usual link", () => {
  for (const k of LINK_KINDS) {
    const p = domainPath(k, token, "Joe's Plumbing & Söhne");
    assert.match(p, /^\/joes-plumbing-sohne\//);
    assert.equal(readDomainPath(p), linkPath(k, token));
    assert.ok(ON_REPORT_DOMAIN.test(linkPath(k, token)));
  }
  assert.equal(slugOf("日本"), "report");
  assert.equal(readDomainPath(`/${slugOf("x".repeat(59) + " yy")}/a${token}`), `/r/${token}`);
  for (const p of ["/", "/login", `/x/${"a".repeat(10)}`, `/x/z${token}`, `/settings/${token}/x`, "/a/b/c"]) assert.equal(readDomainPath(p), null, p);
});

test("a report domain never opens the app", () => {
  for (const p of ["/", "/login", "/settings", "/account", "/home", "/setup", "/api/cron", "/api/gmb/resolve-maps-link", "/api/link-campaigns", "/r", "/api/gmb/pdf/x", "/t/x"]) assert.ok(!ON_REPORT_DOMAIN.test(p), p);
  for (const p of ["/api/gmb/pdf", "/api/gmb/rank-docx", "/r/print/x", "/api/report-domain"]) assert.ok(ON_REPORT_DOMAIN.test(p), p);
});

test("a link still works on its last day", () => {
  assert.equal(linkEnded(null, "2026-12-29"), false);
  assert.equal(linkEnded("2026-12-29", "2026-12-29"), false);
  assert.equal(linkEnded("2026-12-28", "2026-12-29"), true);
});

test("what the worker loads for links needs no sign-in code", () => {
  for (const f of ["store", "domain"]) assert.doesNotMatch(readFileSync(`src/lib/share-links/${f}.ts`, "utf8"), /@\/lib\/auth"|next\/headers|next\/navigation|\.\/visit/, f);
});
