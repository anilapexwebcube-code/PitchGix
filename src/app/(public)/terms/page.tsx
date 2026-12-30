import type { Metadata } from "next";
import { publicMeta } from "@/lib/public-meta";
import Link from "next/link";
import { ADDRESS } from "../company";

export const metadata: Metadata = publicMeta({ title: "Terms of Service", path: "/terms", description: "The terms for using PitchGix and its free Google Business Profile tools." });

const H = ({ children }: { children: React.ReactNode }) => <h2 className="mt-8 text-xl font-semibold text-slate-900">{children}</h2>;

export default function TermsPage() {
  return (
    <article className="max-w-3xl space-y-4 leading-relaxed">
      <h1 className="text-3xl font-semibold text-slate-900">Terms of Service</h1>
      <p className="text-sm text-slate-500">Last updated: 31 December 2026</p>
      <p>These terms apply to everyone who uses the PitchGix application. By signing in you agree to them.</p>

      <H>Use of the service</H>
      <ul className="list-disc space-y-2 pl-6">
        <li>PitchGix is for personal, one-to-one business outreach such as guest-post and PR pitches.</li>
        <li>You must not use it to send spam, bulk unsolicited commercial email, phishing, malware or misleading content.</li>
        <li>You must follow the policies of your email provider (for example the Gmail Program Policies and sending limits) and applicable law, including anti-spam laws such as CAN-SPAM.</li>
        <li>Every email must identify the sender, include a valid postal address and honour unsubscribe requests. PitchGix adds these, and you must not remove them.</li>
      </ul>

      <H>Your account and content</H>
      <p>
        You are responsible for the mailboxes you connect, the contacts you import and the emails you send. Only connect mailboxes you are allowed to use,
        and only import contacts you have a legitimate reason to contact.
      </p>

      <H>Credits and payments</H>
      <ul className="list-disc space-y-2 pl-6">
        <li>Some features use credits. The price is shown before you pay. Payments are handled by Stripe, and the credits are added once Stripe confirms the payment.</li>
        <li>Credits and packages belong to the user who bought them, or who was given them, and not to their team. No other user can use them. They can be used only in PitchGix and cannot be exchanged for money or moved to another user.</li>
        <li>Credits you buy once do not expire. The monthly credits of a package, and free monthly credits, are used first; what is left of them at the end of the month is lost.</li>
        <li>A monthly or yearly package renews by itself. The card it was paid with is saved and charged again at the start of each month, or year, at the price of the package, until you cancel it on the Credits page.</li>
        <li>After you cancel, the package stays until the end of the time you paid for, and nothing more is charged for it. A bigger package starts at once: you pay the full difference for the current month, and for later months that are already paid. A smaller one starts at the next payment.</li>
        <li>If a renewal cannot be charged, you get no monthly credits, and the card is tried again each day for 7 days. After that the package ends.</li>
        <li>If you save a card and switch on the automatic top-up, that card is charged each time your balance drops below the amount you set, until it is switched off or the card is removed.</li>
        <li>When a payment is refunded, or your bank takes it back, the credits or the package it paid for are taken back too, as far as they have not been used.</li>
        <li>If you were charged by mistake or twice, or paid credits did not arrive, contact us and we will correct it or refund you. Other refund requests are decided case by case. Your rights under the law stay as they are.</li>
      </ul>

      <H>Availability</H>
      <p>The service is provided &quot;as is&quot;. We work to keep it available and secure but do not guarantee uninterrupted operation or delivery of any email.</p>

      <H>Suspension</H>
      <p>Access may be suspended for use that breaks these terms or puts the service, mailboxes or recipients at risk.</p>

      <H>Changes and contact</H>
      <p>These terms may be updated; the date above shows the latest version. Contact: PitchGix, {ADDRESS}.</p>
      <p>See also the <Link href="/privacy" className="text-brand-600 underline">Privacy Policy</Link>.</p>
    </article>
  );
}
