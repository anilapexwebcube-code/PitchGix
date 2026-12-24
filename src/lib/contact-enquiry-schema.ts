import { z } from "zod";
import { CONTACT_ENQUIRY_TYPES, CONTACT_LIMITS, CONTACT_MESSAGES, type ContactErrors, type ContactField } from "./contact-enquiry";

const tooLong = (max: number) => `Keep this to ${max.toLocaleString("en-US")} characters or fewer.`;
/** One line of text: line breaks and control characters become a space (these words end up in email headers). */
const line = (field: "name" | "email" | "subject") => z.string({ error: CONTACT_MESSAGES[field] })
  .overwrite((s) => s.replace(/[\p{Cc}\s]+/gu, " ").trim())
  .min(CONTACT_LIMITS[field].min, CONTACT_MESSAGES[field])
  .max(CONTACT_LIMITS[field].max, tooLong(CONTACT_LIMITS[field].max));

export const contactEnquirySchema = z.object({
  name: line("name"),
  email: line("email").email(CONTACT_MESSAGES.email),
  subject: line("subject"),
  type: z.enum(CONTACT_ENQUIRY_TYPES, { error: CONTACT_MESSAGES.type }),
  message: z.string({ error: CONTACT_MESSAGES.message })
    // keeps line breaks and tabs; PostgreSQL text cannot hold a NUL
    .overwrite((s) => s.replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n\t]/gu, "").trim())
    .min(CONTACT_LIMITS.message.min, CONTACT_MESSAGES.message)
    .max(CONTACT_LIMITS.message.max, tooLong(CONTACT_LIMITS.message.max)),
});

export type ContactEnquiry = z.infer<typeof contactEnquirySchema>;

/** The first problem of each field, for the form to show next to it. */
export function contactErrors(error: z.ZodError): ContactErrors {
  const out: ContactErrors = {};
  for (const i of error.issues) {
    const field = i.path[0] as ContactField | undefined;
    if (field && !out[field]) out[field] = i.message;
  }
  return out;
}
