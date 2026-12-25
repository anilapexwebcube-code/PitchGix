import test from "node:test";
import assert from "node:assert/strict";
import { placeOfId, preview } from "./imap-feed";

test("the first words of an email, also when it is cut off in the middle", () => {
  const long = Buffer.from("Grüße aus Köln, ".repeat(40)).toString("base64");
  assert.match(preview(Buffer.from(long.slice(0, 401)), "base64", "utf-8", false), /^Grüße aus Köln, Grüße/);
  assert.equal(preview(Buffer.from("Caf=C3=A9 =\r\nnow=C3"), "quoted-printable", "utf-8", false), "Café now");
  assert.equal(preview(Buffer.from("<html><head><title>T</title><style>p{}</style></head><p>Hi &amp; bye</p><a hre"), "7bit", "utf-8", true), "Hi & bye");
  assert.equal(preview(Buffer.from([0x47, 0x72, 0xfc, 0xdf]), "8bit", "iso-8859-1", false), "Grüß");
  assert.equal(preview(Buffer.from("x"), "7bit", "no-such-charset", false), "x");
});
test("where an email is", () => {
  assert.deepEqual([placeOfId("7:12"), placeOfId("7:12:Clients%2FA%3AB")], [{ v: "7", uid: 12, path: "INBOX" }, { v: "7", uid: 12, path: "Clients/A:B" }]);
});
