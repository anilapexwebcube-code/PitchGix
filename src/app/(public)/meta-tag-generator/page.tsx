import { Suspense } from "react";
import { publicMeta } from "@/lib/public-meta";
import { LinkButton, PageHeader, PanelSkeleton } from "@/components/ui";
import { BrandGradient } from "@/components/premium";
import { MetaTagGenerator } from "@/components/gmb/meta-tag-generator";

export const metadata = publicMeta({
  title: "Free Meta Tag Generator for SEO", path: "/meta-tag-generator",
  description: "Analyze a public webpage, check its existing SEO metadata, and generate three title tag and meta description options. Free with no sign-in.",
});

const STEPS = [
  {
    title: "Enter a public webpage URL",
    description: "The generator reads the page’s existing title, description, main heading, and visible text so its suggestions have context.",
  },
  {
    title: "Add a focus keyword if you have one",
    description: "A target phrase can guide the wording. Leave it blank and the generator will infer a relevant keyword from the page.",
  },
  {
    title: "Review the existing SEO metadata",
    description: "Check title and description lengths, missing or duplicate metadata, keyword usage, and how the title compares with the page heading.",
  },
  {
    title: "Compare, preview, and copy",
    description: "Choose from three title tag and meta description ideas, preview them on desktop or mobile, then copy the wording into your website editor.",
  },
];

const TIPS = [
  {
    title: "Describe this page, not the whole business",
    description: "Make each title and description specific to the page someone will reach. Accurate wording sets a clear expectation before the click.",
  },
  {
    title: "Use your focus keyword naturally",
    description: "Include the phrase where it helps explain the page. Repeating keywords unnaturally makes search snippets harder to read.",
  },
  {
    title: "Keep it concise and easy to scan",
    description: "Use the character counters as practical targets, then review the search preview. Search engines can truncate or rewrite snippets.",
  },
];

const FAQ = [
  {
    question: "What does this meta tag generator do?",
    answer: "It analyzes a public webpage, checks its current SEO metadata, and creates three AI-assisted title tag and meta description suggestions based on the page content.",
  },
  {
    question: "Is the AI meta tag generator free to use?",
    answer: "Yes. You can use it without an account or sign-in. To keep the free tool available, generation is limited to five requests every 15 minutes per network.",
  },
  {
    question: "Will the generator change my website?",
    answer: "No. It only returns suggestions for you to review and copy. Add the title and description to your site using your CMS or website code.",
  },
  {
    question: "How long should an SEO title and meta description be?",
    answer: "This tool keeps suggested titles to 60 characters and descriptions to 158 characters as practical guidelines. Search result display also depends on pixel width, device, and Google's choices.",
  },
  {
    question: "Do I need to enter a focus keyword?",
    answer: "No. The keyword field is optional. Add a relevant search phrase to guide the suggestions, or leave it empty to let the generator infer a keyword from your page.",
  },
  {
    question: "Will Google always show the title and description I add?",
    answer: "No. Search engines may select different page text or rewrite a title or description to better match a search. The preview is an estimate, not a guarantee of how a result will appear.",
  },
];

function Body() {
  return (
    <>
      <PageHeader
        eyebrow="Free tool · No sign-in required"
        title={<><BrandGradient>AI</BrandGradient> meta tag generator</>}
        description="Analyze a public page, check its existing SEO tags, and create three title and meta description options. Up to 5 generations every 15 minutes per network."
        actions={<LinkButton href="/gmb/meta-tags" variant="secondary">Open in app</LinkButton>}
      />
      <MetaTagGenerator />
      <div className="mt-10 space-y-8">
        <section aria-labelledby="meta-tags-overview" className="space-y-3">
          <h2 id="meta-tags-overview" className="text-xl font-semibold text-slate-900">Free meta tag generator for SEO titles and descriptions</h2>
          <p className="text-sm leading-6 text-slate-600">
            Write clearer search snippets with an AI meta tag generator that starts from your actual page. PitchGix checks the current title tag,
            meta description, heading, and readable page copy before suggesting three alternatives. Add an optional focus keyword, compare the
            results with your existing metadata, and copy the version that best represents the page.
          </p>
          <p className="text-sm leading-6 text-slate-600">
            The tool does not publish changes or guarantee search rankings. Treat each suggestion as a draft: check that it is accurate, useful
            to a searcher, and consistent with the content on your website.
          </p>
        </section>

        <section aria-labelledby="meta-tags-how-it-works" className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">A simple workflow</p>
            <h2 id="meta-tags-how-it-works" className="mt-1 text-xl font-semibold text-slate-900">How to use the AI meta tag generator</h2>
          </div>
          <ol className="grid gap-3 sm:grid-cols-2">
            {STEPS.map((step, index) => (
              <li key={step.title} className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)]">
                <span className="grid size-7 place-items-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700" aria-hidden="true">
                  {index + 1}
                </span>
                <h3 className="mt-3 text-sm font-semibold text-slate-900">{step.title}</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">{step.description}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="title-and-description" className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Search snippet basics</p>
            <h2 id="title-and-description" className="mt-1 text-xl font-semibold text-slate-900">Title tags and meta descriptions have different jobs</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <article className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)]">
              <h3 className="text-sm font-semibold text-slate-900">SEO title tag</h3>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                A page title helps people and search engines understand what the page is about. Make it distinct, concise, and closely matched to
                the page content; it may appear as the clickable heading in search results.
              </p>
            </article>
            <article className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)]">
              <h3 className="text-sm font-semibold text-slate-900">Meta description</h3>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                A meta description summarizes a page and can help searchers decide which result to open. Make it useful and specific, while
                remembering that Google may show a different excerpt from the page.
              </p>
            </article>
          </div>
        </section>

        <section aria-labelledby="meta-tag-writing-tips" className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Before you publish</p>
            <h2 id="meta-tag-writing-tips" className="mt-1 text-xl font-semibold text-slate-900">Practical tips for writing better meta tags</h2>
          </div>
          <ul className="grid gap-3 sm:grid-cols-3">
            {TIPS.map((tip) => (
              <li key={tip.title} className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)]">
                <h3 className="text-sm font-semibold text-slate-900">{tip.title}</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">{tip.description}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="meta-tag-faq" className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface px-5 py-2 shadow-[var(--pgx-card-shadow)] sm:px-7">
          <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-brand-700">Good to know</p>
          <h2 id="meta-tag-faq" className="mb-1 mt-1 text-xl font-semibold text-slate-900">Meta tag generator FAQs</h2>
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
      </div>
    </>
  );
}

export default function Page() {
  return <Suspense fallback={<PanelSkeleton rows={5} />}><Body /></Suspense>;
}
