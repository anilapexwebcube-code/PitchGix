import assert from "node:assert/strict";
import test from "node:test";
import { contactFieldError } from "./contact-enquiry";
import { enquiryMail } from "./contact-enquiry-notify";
import { contactEnquirySchema, contactErrors } from "./contact-enquiry-schema";

test("contact enquiry fields are trimmed and valid submissions are accepted", () => {
  const parsed = contactEnquirySchema.safeParse({
    name: "  Alex Smith  ",
    email: "  alex@example.com  ",
    subject: "  Login help  ",
    type: "Account Issues",
    message: "  I cannot sign in.  ",
  });

  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.name, "Alex Smith");
    assert.equal(parsed.data.email, "alex@example.com");
    assert.equal(parsed.data.message, "I cannot sign in.");
  }
});

test("contact enquiry validation rejects unknown categories and oversized messages", () => {
  const base = {
    name: "Alex Smith",
    email: "alex@example.com",
    subject: "Login help",
    type: "Sales",
    message: "I cannot sign in.",
  };
  assert.equal(contactEnquirySchema.safeParse(base).success, false);
  assert.equal(contactEnquirySchema.safeParse({ ...base, type: "Account Issues", message: "x".repeat(5001) }).success, false);
});

const good = { name: "Alex Smith", email: "alex@example.com", subject: "Login help", type: "Account Issues", message: "I cannot sign in." } as const;

test("contact enquiry errors name each wrong field, and match what the form shows", () => {
  const bad = { name: "A", email: "alex@", subject: " ", type: "", message: "short" };
  const parsed = contactEnquirySchema.safeParse(bad);
  assert.equal(parsed.success, false);
  if (parsed.success) return;
  const errors = contactErrors(parsed.error);
  for (const field of ["name", "email", "subject", "type", "message"] as const) assert.equal(errors[field], contactFieldError(field, bad[field]), field);
  assert.deepEqual(Object.keys(contactErrors(contactEnquirySchema.safeParse({}).error!)).sort(), ["email", "message", "name", "subject", "type"]);
});

test("contact enquiry text cannot add email headers or characters the database refuses", () => {
  const parsed = contactEnquirySchema.parse({ ...good, subject: "Help\r\nBcc: all@example.com", message: "First line\r\nSecond\u0000 line" });
  assert.equal(parsed.subject, "Help Bcc: all@example.com");
  assert.equal(parsed.message, "First line\nSecond line");
});

test("the admins' email escapes what the visitor typed", () => {
  const mail = enquiryMail({ ...good, message: "<script>alert(1)</script>" }, "https://pitchgix.test/team#enquiries");
  assert.ok(!mail.html.includes("<script>"));
  assert.ok(mail.text.includes("<script>alert(1)</script>"));
  assert.equal(mail.subject, "New enquiry (Account Issues): Login help");
});
