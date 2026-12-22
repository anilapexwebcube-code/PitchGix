import type { Metadata } from "next";
import { publicMeta } from "@/lib/public-meta";
import Link from "next/link";
import { ReviewResponseGenerator } from "@/components/gmb/review-response-generator";
import { PageHeader } from "@/components/ui";
import { BrandGradient } from "@/components/premium";

export const metadata: Metadata = publicMeta({
  title: "AI Review Response Generator for Google Reviews", path: "/ai-review-response-generator",
  description: "Find a business's Google reviews or paste one, see what the customer liked and complained about, and get a reply you can edit. Free, no sign-in.",
});

const STEPS = [
  {
    title: "Find the review",
    description: "Search for the business by name and city, or paste its Google Maps link or Place ID, then choose a review. Or paste any review yourself.",
  },
  {
    title: "Add your details",
    description: "Your business name, a tone, an optional sign-off, and how customers can reach you. The reply uses only what you give it.",
  },
  {
    title: "Read the analysis",
    description: "See the mood of the review, what went wrong, what they praised, and any warning that a manager should see it first.",
  },
  {
    title: "Copy, edit or regenerate",
    description: "Adjust the wording, ask for a different version, then paste it into Reply on your Google Business Profile.",
  },
];

const PROMISES = [
  {
    title: "It flags the reviews not to answer in a hurry",
    description: "Injury, refund or compensation demands, legal threats, regulators, named staff and discrimination claims are flagged before you write anything.",
  },
  {
    title: "It never promises what you didn’t agree to",
    description: "No refunds, discounts or freebies in writing, no admission of fault, and no asking the customer to change their review. A check warns you if an edit adds one.",
  },
  {
    title: "It writes for Google",
    description: "Two to four plain sentences in the customer’s language, naming what they actually said. Google shows only the first lines of a reply.",
  },
];

const FAQ = [
  {
    question: "Which reviews can it fetch from Google?",
    answer: "Google’s Places API shares up to five reviews per business, chosen by Google as the most relevant, so the newest review may not be among them. With the PitchGix browser extension, the newest 30 are read from Google Maps in your own browser, and the ones you already answered are marked. To answer any other review, copy it from Google and paste it in.",
  },
  {
    question: "Does it post the reply for me?",
    answer: "No. Only the business owner or a manager signed in to the Business Profile can reply. Copy the reply, open the review on Google, choose Reply and paste it.",
  },
  {
    question: "Should I reply to every Google review?",
    answer: "Google recommends replying to reviews, both good and bad. A short, specific reply shows customers you read what they wrote.",
  },
  {
    question: "Can it get a bad review removed?",
    answer: "No, and the reply never asks the customer to change or remove their review. If a review breaks Google’s policies, for example spam or a review of the wrong business, report it to Google from your Business Profile.",
  },
  {
    question: "What does “Handle with care” mean?",
    answer: "The review mentions something where a careless public reply could cost you, such as an injury, a refund demand, a lawyer or a regulator. Have a manager read it, and take the conversation offline.",
  },
  {
    question: "Is it free, and is anything stored?",
    answer: "Yes, it’s free without an account, up to 10 replies and 10 review lookups every 15 minutes per network. Reviews and replies are not saved, and the AI request is sent with storage turned off.",
  },
];

export default function Page() {
  return (
    <>
      <PageHeader
        eyebrow="Free tool · No sign-in required"
        title={<><BrandGradient>AI</BrandGradient> review response generator</>}
        description="Find a Google review or paste one. It reads it first, including what went wrong, what they praised and whether a casual reply could cost you, then writes a reply you can edit."
      />
      <ReviewResponseGenerator />
      <div className="mt-10 space-y-8">
        <section aria-labelledby="review-reply-how" className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">How it works</p>
            <h2 id="review-reply-how" className="mt-1 text-xl font-semibold text-slate-900">From review to reply in four steps</h2>
          </div>
          <ol className="grid gap-3 sm:grid-cols-2">
            {STEPS.map((step, index) => (
              <li key={step.title} className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)]">
                <span className="grid size-7 place-items-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700" aria-hidden="true">{index + 1}</span>
                <h3 className="mt-3 text-sm font-semibold text-slate-900">{step.title}</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">{step.description}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="review-reply-why" className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Built for review replies</p>
            <h2 id="review-reply-why" className="mt-1 text-xl font-semibold text-slate-900">Why not just ask a general chatbot?</h2>
          </div>
          <ul className="grid gap-3 sm:grid-cols-3">
            {PROMISES.map((item) => (
              <li key={item.title} className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)]">
                <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">{item.description}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="review-reply-faq" className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface px-5 py-2 shadow-[var(--pgx-card-shadow)] sm:px-7">
          <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-brand-700">Good to know</p>
          <h2 id="review-reply-faq" className="mb-1 mt-1 text-xl font-semibold text-slate-900">Replying to Google reviews</h2>
          {FAQ.map((item) => (
            <details key={item.question} className="group border-b border-line py-4 last:border-b-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-slate-800 marker:hidden">
                {item.question}
                <span className="text-xl text-brand-700 transition-transform group-open:rotate-45" aria-hidden="true">+</span>
              </summary>
              <p className="mt-2 text-sm leading-6 text-slate-600">{item.answer}</p>
            </details>
          ))}
        </section>

        <p className="text-sm text-slate-600">
          Want more reviews to reply to? Make a direct review link and QR code with the free{" "}
          <Link href="/google-review-link" className="font-medium text-brand-700 hover:underline">Google review link generator</Link>.
        </p>
      </div>
    </>
  );
}
