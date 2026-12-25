// The Contact Us form's rules and words, shared by the form in the browser and the API that checks it again.
export const CONTACT_ENQUIRY_TYPES = [
  "General Support",
  "Technical Issues",
  "Campaign Management",
  "Account Issues",
  "Other",
] as const;

export type ContactEnquiryType = (typeof CONTACT_ENQUIRY_TYPES)[number];

export const CONTACT_FIELDS = ["name", "email", "type", "subject", "message"] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number];
export type ContactErrors = Partial<Record<ContactField, string>>;

export const CONTACT_LIMITS = {
  name: { min: 2, max: 120 },
  email: { min: 1, max: 254 },
  subject: { min: 3, max: 160 },
  message: { min: 10, max: 5000 },
} as const;

export const CONTACT_MESSAGES: Record<ContactField, string> = {
  name: "Enter your name (at least 2 characters).",
  email: "Enter a valid email address, like you@example.com.",
  type: "Choose an enquiry type.",
  subject: "Enter a subject (at least 3 characters).",
  message: "Tell us a little more (at least 10 characters).",
};

/** A quick check while the person fills the form in. The API's schema has the final say. */
export function contactFieldError(field: ContactField, value: string): string | undefined {
  const v = value.trim();
  if (field === "type") return (CONTACT_ENQUIRY_TYPES as readonly string[]).includes(v) ? undefined : CONTACT_MESSAGES.type;
  const { min, max } = CONTACT_LIMITS[field];
  if (v.length < min) return CONTACT_MESSAGES[field];
  if (v.length > max) return `Keep this to ${max.toLocaleString("en-US")} characters or fewer.`;
  if (field === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return CONTACT_MESSAGES.email;
  return undefined;
}
