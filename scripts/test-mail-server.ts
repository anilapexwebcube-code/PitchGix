// Local SMTP "catch-all" for testing without sending real email.
//   npm run test-mail          -> listens on 127.0.0.1:2525
// Add a mailbox of type "Other" with SMTP host 127.0.0.1, port 2525, SSL off, any username/password,
// IMAP host empty. Every email is saved to .data/test-mail/*.eml and printed here.
// Recipients whose address starts with "bounce" are rejected with 550 to test bounce handling.
import fs from "node:fs";
import path from "node:path";
import { SMTPServer } from "smtp-server";

const PORT = Number(process.env.TEST_SMTP_PORT || 2525);
const dir = path.resolve(".data/test-mail");
fs.mkdirSync(dir, { recursive: true });
let n = 0;

const server = new SMTPServer({
  secure: false,
  disabledCommands: ["STARTTLS"],
  allowInsecureAuth: true,
  authOptional: true,
  banner: "outreach-mailer test server",
  onAuth(_auth, _session, cb) { cb(null, { user: "test" }); },
  onRcptTo(addr, _session, cb) {
    if (/^bounce/i.test(addr.address)) return cb(Object.assign(new Error("5.1.1 User unknown (test bounce)"), { responseCode: 550 }));
    cb();
  },
  onData(stream, session, cb) {
    const chunks: Buffer[] = [];
    stream.on("data", (c: Buffer) => chunks.push(c));
    stream.on("end", () => {
      const raw = Buffer.concat(chunks);
      const file = path.join(dir, `${Date.now()}-${++n}.eml`);
      fs.writeFileSync(file, raw);
      const head = raw.toString("utf8").split(/\r?\n\r?\n/)[0];
      const subject = /^Subject: (.*)$/im.exec(head)?.[1] ?? "";
      console.log(`[test-mail] ${session.envelope.mailFrom && session.envelope.mailFrom.address} -> ${session.envelope.rcptTo.map((r) => r.address).join(", ")} | ${subject} | ${path.basename(file)}`);
      cb();
    });
  },
});

server.listen(PORT, "127.0.0.1", () => console.log(`[test-mail] listening on 127.0.0.1:${PORT}, saving to ${dir}`));
