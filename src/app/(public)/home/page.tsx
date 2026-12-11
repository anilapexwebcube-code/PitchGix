import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Guest post and PR outreach", description: "PitchGix sends personal outreach emails from your own mailbox, follows up, and tracks replies." };

const FEATURES = [
  ["Send from your own mailbox", "Connect Gmail, Google Workspace, Outlook / Microsoft 365 or any SMTP/IMAP account. Emails go out from your address, one by one, within daily limits and sending hours you set."],
  ["Personal sequences", "Write a first email and follow-ups with variables such as {{first_name}} and {{website}}. Follow-ups stop automatically when someone replies."],
  ["Reply and bounce tracking", "PitchGix checks the connected inbox for replies, auto-replies and bounces to the emails it sent, and updates each contact."],
  ["Unsubscribe and do-not-contact", "Every email carries an unsubscribe option. People who ask to stop are never emailed again."],
  ["Contacts and lists", "Import contacts from CSV or Excel, organise them into lists, and see each contact's full history."],
  ["Team workspace", "Up to a small team shares one workspace, with campaign statistics for opens, clicks, replies and bounces."],
];

export default function HomePage() {
  return (
    <div className="space-y-12">
      <section className="space-y-4">
        <h1 className="text-4xl font-semibold tracking-tight text-slate-900">Guest post and PR outreach: pitch, follow up, publish.</h1>
        <p className="max-w-2xl text-lg text-slate-600">
          PitchGix is an outreach tool for guest-post and PR teams. It sends personal, one-to-one emails to website owners and editors from your own
          mailbox, follows up on a schedule, and stops as soon as they reply.
        </p>
        <div className="flex gap-3">
          <Link href="/login" className="rounded-full bg-brand-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-700">Sign in</Link>
          <Link href="/privacy" className="rounded-full border border-slate-300 px-5 py-2.5 text-sm font-medium hover:bg-slate-50">Privacy Policy</Link>
        </div>
      </section>
      <section className="grid gap-6 sm:grid-cols-2">
        {FEATURES.map(([h, p]) => (
          <div key={h} className="rounded-2xl border border-slate-200 p-5">
            <h2 className="font-semibold text-slate-900">{h}</h2>
            <p className="mt-1 text-sm text-slate-600">{p}</p>
          </div>
        ))}
      </section>
      <section className="rounded-2xl bg-slate-50 p-6 text-sm text-slate-600">
        <h2 className="mb-2 font-semibold text-slate-900">How PitchGix uses Google account access</h2>
        <p>
          When you connect a Gmail or Google Workspace mailbox, PitchGix asks for permission to send email on your behalf (to deliver your outreach emails)
          and to read your mailbox (to find replies and bounces to those emails). Details are in the <Link href="/privacy" className="text-brand-600 underline">Privacy Policy</Link>.
        </p>
      </section>
    </div>
  );
}
