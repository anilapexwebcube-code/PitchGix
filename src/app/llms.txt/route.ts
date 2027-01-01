import { PUBLIC_PAGES, SITE_URL } from "@/lib/public-meta";

// /llms.txt: a short plain-text guide to the public site for AI assistants (llmstxt.org).
const ABOUT: Record<string, string> = {
  "/home": "What PitchGix is: personal outreach emails from your own mailbox, follow-ups, replies and deals tracked to paid, plus local SEO tools.",
  "/free-tools": "All free tools, no sign-in.",
  "/pricing": "Monthly and yearly packages, credits bought once, what credits are used for, and common questions about paying.",
  "/gbp-suspension-checker": "Check a Google Business Profile for suspension risk: a risk score, a verdict per Google rule, and fix and appeal steps.",
  "/ai-review-response-generator": "Write a reply to a Google review with AI.",
  "/google-review-link": "Make a direct Google review link and QR code for a business.",
  "/meta-tag-generator": "Check a page's SEO title and meta description and get three better options.",
  "/help": "Step-by-step guides to every tool in the app and to the free tools.",
  "/privacy": "Privacy policy.",
  "/terms": "Terms of service.",
  "/contact": "Contact the PitchGix team: enquiry form, email, phone, WhatsApp and offices.",
};

export function GET() {
  const lines = PUBLIC_PAGES.map((p) => `- [${p.path}](${SITE_URL}${p.path}): ${ABOUT[p.path]}`);
  const body = `# PitchGix\n\n> Outreach and local SEO workspace for agencies and teams. The app is for invited teams; the free tools need no account.\n\n## Pages\n\n${lines.join("\n")}\n`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
