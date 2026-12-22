import type { Metadata } from "next";
import { publicMeta } from "@/lib/public-meta";
import { LinkButton, PageHeader } from "@/components/ui";
import { BrandGradient } from "@/components/premium";
import { SuspensionChecker, WhatWeCheck } from "@/components/gmb/suspension-checker";

export const metadata: Metadata = publicMeta({
  title: "Free Google Business Profile Suspension Checker", path: "/gbp-suspension-checker",
  description:
    "Check if a Google Business Profile is suspended or at risk. Free risk score, a verdict for each of Google's rules, and the steps to fix and appeal. No sign-in.",
});

const REASONS = [
  ["Keywords in the business name", "Adding the city, a service or “best” to the name is the most common reason. The name must match your signage."],
  ["An address customers can’t visit", "PO boxes and virtual offices aren’t allowed. A co-working desk needs signage and staff to count."],
  ["Service-area rules", "If you go to customers, the address must be hidden and service areas listed instead."],
  ["Duplicate profiles", "Two profiles for one location, or one phone number on several businesses, look like spam."],
  ["Fake or rewarded reviews", "Paying, rewarding or filtering reviews (review gating) can freeze reviews or suspend the profile."],
  ["Big edits at once", "Changing the name and category together can look like a new business taking over a profile."],
];

const FAQ = [
  ["Can this tool see if my profile is suspended?", "It can see what the public sees. A hard suspension removes the listing from Google Maps, and the tool reports that. A soft suspension (Google calls it “disabled”) leaves the listing visible but locks the owner out, so only you can see it, in Business Profile. The tool then shows the risks that usually cause it."],
  ["What is the difference between a soft and a hard suspension?", "These are industry words; Google only says “suspended or disabled”. Hard: the listing is gone from Search and Maps. Soft: it stays visible, but the owner can’t manage it and it may show as unverified."],
  ["How do I get a suspended profile back?", "Fix what broke the rules first, then appeal once in Google’s Appeals tool with documents that show the same name and address as the profile: a business registration, licence, tax certificate or utility bill. Google replies by email, usually within 5 business days."],
  ["Should I make a new profile instead?", "No. A new profile for the same business is a duplicate and makes things worse. Appeal the existing one."],
  ["Where do the rules come from?", "Each check links to the Google page it is based on, mostly the Guidelines for representing your business on Google and the Maps content policy. Where Google says nothing (soft vs hard suspension), the source is marked as industry."],
  ["Is it free?", "Yes, without an account. To keep it free, each network can check 5 listings every 15 minutes."],
];

const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
};

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c") }} />
      <PageHeader
        eyebrow="Free tool · No sign-in required"
        title={<>Google Business Profile <BrandGradient>suspension checker</BrandGradient></>}
        description="See if a listing is suspended or at risk: a risk score, a verdict for each of Google's rules with its source, and the steps to fix and appeal. Up to 5 checks every 15 minutes per network."
        actions={<LinkButton href="/gmb/suspension-check" variant="secondary">Open in app</LinkButton>}
      />
      <SuspensionChecker />

      <div className="mt-12 space-y-10">
        <section aria-labelledby="checks-title" className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">What it checks</p>
            <h2 id="checks-title" className="mt-1 text-xl font-semibold text-slate-900">19 checks based on Google’s own rules</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">
              Every check says what it found, the rule it is based on with a link to Google’s page, what to do, and what public data can’t show.
            </p>
          </div>
          <WhatWeCheck />
        </section>

        <section aria-labelledby="reasons-title" className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Why profiles get suspended</p>
            <h2 id="reasons-title" className="mt-1 text-xl font-semibold text-slate-900">The usual reasons, in plain words</h2>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {REASONS.map(([title, text]) => (
              <li key={title} className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)]">
                <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">{text}</p>
              </li>
            ))}
          </ul>
          <p className="text-xs leading-5 text-slate-500">
            Since 2025 Google checks profile edits with AI before they go live, and since 2026 it can pause new reviews and warn shoppers when it finds fake ones.
          </p>
        </section>

        <section aria-labelledby="faq-title" className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface px-5 py-2 shadow-[var(--pgx-card-shadow)] sm:px-7">
          <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-brand-700">Good to know</p>
          <h2 id="faq-title" className="mb-1 mt-1 text-xl font-semibold text-slate-900">Suspension checker FAQs</h2>
          {FAQ.map(([q, a]) => (
            <details key={q} className="group border-b border-line py-4 last:border-b-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-slate-800 marker:hidden">
                {q}
                <span className="text-xl text-brand-700 transition-transform group-open:rotate-45" aria-hidden="true">+</span>
              </summary>
              <p className="mt-2 text-sm leading-6 text-slate-600">{a}</p>
            </details>
          ))}
        </section>
      </div>
    </>
  );
}
