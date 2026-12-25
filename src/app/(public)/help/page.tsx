import type { Metadata } from "next";
import Link from "next/link";
import { publicMeta } from "@/lib/public-meta";
import { CATEGORIES, guideOf, GUIDES, SEARCH_ITEMS } from "@/lib/help";
import { GuideSearch } from "@/components/help/guide-search";
import { GuideCard } from "@/components/help/parts";
import { Icon } from "@/components/icons";
import { AuroraBackdrop, BrandGradient } from "@/components/premium";
import { LinkButton } from "@/components/ui";

export const metadata: Metadata = publicMeta({
  title: "Help and Guides: How to Use Every PitchGix Tool", path: "/help",
  description: "Step-by-step guides with real screenshots for every PitchGix tool: email campaigns, replies, deals, Google reviews, posts, audits and map rank scans.",
});

/** Shown beside the search box: what a new teammate reads first. */
const FIRST = ["sign-in-and-security", "find-your-way", "connect-a-mailbox", "add-a-business"].map((s) => guideOf(s)!);

export default function HelpPage() {
  return (
    <>
      <GuideSearch
        items={SEARCH_ITEMS}
        hero={
          <>
            <AuroraBackdrop fill />
            <p className="text-xs font-semibold uppercase tracking-[.12em] text-brand-700">Help and guides</p>
            <h1 className="mt-2 text-balance text-4xl font-bold tracking-[-0.03em] text-slate-900 sm:text-5xl">Learn <BrandGradient>PitchGix</BrandGradient> one task at a time</h1>
            <p className="mt-4 text-base leading-7 text-slate-600">
              {GUIDES.length} short guides to the tools in your workspace. Each one starts with what to have ready, then shows the steps, with pictures of the real pages.
            </p>
          </>
        }
        aside={
          <div className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-2 shadow-[var(--pgx-card-shadow)]">
            <h2 className="px-3 pb-1 pt-2 text-sm font-semibold text-slate-900">New here? Start with these</h2>
            <ol>
              {FIRST.map((g) => (
                <li key={g.slug}>
                  <Link href={`/help/${g.slug}`} className="group flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-slate-100">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon name={g.icon} size={16} /></span>
                    <span className="min-w-0 flex-1 text-sm font-medium text-slate-800">{g.title}</span>
                    <Icon name="arrowRight" size={15} className="text-slate-500 transition-transform group-hover:translate-x-1" />
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        }
        chips={
          <nav aria-label="Guide categories" className="mt-7 flex flex-wrap gap-2">
            {CATEGORIES.map((c) => (
              <a key={c.id} href={`#${c.id}`} className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-surface px-3 py-1.5 text-[0.8125rem] font-medium text-slate-700 hover:border-slate-400 hover:text-slate-900">
                <Icon name={c.icon} size={14} />{c.title}<span className="text-slate-500 tabular-nums">{c.guides.length}</span>
              </a>
            ))}
          </nav>
        }
      >
        <div className="mt-14 space-y-14">
          {CATEGORIES.map((c, i) => (
            <section key={c.id} id={c.id} aria-labelledby={`${c.id}-title`} className="scroll-mt-24">
              <h2 id={`${c.id}-title`} className="text-2xl font-bold tracking-tight text-slate-900"><span className="text-brand-700">{i + 1}.</span> {c.title}</h2>
              <p className="mt-1.5 max-w-2xl text-sm leading-6 text-slate-600">{c.text}</p>
              <div className={`mt-5 grid gap-4 sm:grid-cols-2 ${c.guides.length % 3 && c.guides.length % 4 === 0 ? "lg:grid-cols-4" : c.guides.length === 2 ? "" : "lg:grid-cols-3"}`}>
                {c.guides.map((g) => <GuideCard key={g.slug} guide={{ slug: g.slug, title: g.title, summary: g.summary, icon: g.icon, steps: g.steps.length }} />)}
              </div>
            </section>
          ))}
        </div>
      </GuideSearch>

      <section aria-labelledby="stuck-title" className="mt-16 flex flex-wrap items-center justify-between gap-5 rounded-2xl border border-[var(--pgx-card-border)] bg-[var(--color-surface-2)] px-6 py-6">
        <div>
          <h2 id="stuck-title" className="text-lg font-semibold text-slate-900">Cannot open a tool?</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">An admin of your workspace chooses which tools each team can use. Ask them to add it, or read <Link href="/help/team-and-access" className="font-semibold text-brand-700 hover:underline">how access works</Link>.</p>
        </div>
        <LinkButton href="/free-tools" variant="secondary">Try the free tools</LinkButton>
      </section>
    </>
  );
}
