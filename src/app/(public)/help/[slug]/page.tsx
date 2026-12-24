import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { publicMeta } from "@/lib/public-meta";
import { accessText, categoryOf, guideOf, GUIDES, plain } from "@/lib/help";
import shots from "@/lib/help/shots.json";
import { GuideNav } from "@/components/help/guide-nav";
import { GuideText } from "@/components/help/parts";
import { ShotFigure } from "@/components/help/shot";
import { Icon } from "@/components/icons";
import { Card, LinkButton } from "@/components/ui";

const SIZES: Record<string, { width: number; height: number }> = shots;

/** Every guide is built ahead, so there is nothing to wait for; an unknown address must still answer 404. */
export const instant = false;
export const generateStaticParams = () => GUIDES.map((g) => ({ slug: g.slug }));

export async function generateMetadata({ params }: PageProps<"/help/[slug]">): Promise<Metadata> {
  const g = guideOf((await params).slug);
  return g ? publicMeta({ title: g.title, path: `/help/${g.slug}`, description: plain(g.summary) }) : {};
}

const ON_PAGE = [["need", "What you need"], ["steps", "Step by step"], ["tips", "Tips"], ["questions", "Questions"], ["related", "Related guides"]];

export default async function GuidePage({ params }: PageProps<"/help/[slug]">) {
  const { slug } = await params;
  const guide = guideOf(slug);
  if (!guide) notFound();
  const category = categoryOf(slug), at = GUIDES.indexOf(guide);
  const previous = GUIDES[at - 1], next = GUIDES[at + 1];
  const h2 = "text-xl font-bold tracking-tight text-slate-900";
  return (
    <div className="grid gap-8 lg:grid-cols-[15.5rem_minmax(0,1fr)] lg:gap-12">
      <div><GuideNav slug={slug} /></div>
      <article className="min-w-0">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-slate-500">
          <Link href="/help" className="hover:text-slate-900 hover:underline">Help</Link>
          <Icon name="chevronRight" size={13} />
          <Link href={`/help#${category.id}`} className="hover:text-slate-900 hover:underline">{category.title}</Link>
        </nav>
        <h1 className="mt-3 max-w-3xl text-3xl font-bold leading-tight tracking-[-0.03em] text-slate-900 sm:text-4xl">{guide.title}</h1>
        <p className="mt-3 max-w-3xl text-base leading-7 text-slate-600"><GuideText>{guide.summary}</GuideText></p>
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 text-[0.8125rem] text-slate-600">
          {/* not fetched ahead: for a visitor it leads to sign-in */}
          <LinkButton href={guide.open.href} prefetch={false}>{guide.open.label}<Icon name="arrowRight" size={15} /></LinkButton>
          <span className="flex items-center gap-1.5"><Icon name="lists" size={15} />{guide.steps.length} steps</span>
          <span className="flex items-center gap-1.5"><Icon name="user" size={15} />{accessText(guide)}</span>
        </div>

        <nav aria-label="On this page" className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-line py-3 text-[0.8125rem]">
          <span className="font-semibold text-slate-900">On this page</span>
          {ON_PAGE.map(([id, label]) => <a key={id} href={`#${id}`} className="text-slate-600 hover:text-brand-700 hover:underline">{label}</a>)}
        </nav>

        <div id="need" className="mt-8 scroll-mt-24">
          <Card title="What you need">
            <ul className="space-y-2.5 text-sm leading-6 text-slate-700">
              {guide.need.map((x) => <li key={x} className="flex gap-2.5"><Icon name="check" size={16} className="mt-1 text-emerald-600" /><span><GuideText>{x}</GuideText></span></li>)}
            </ul>
          </Card>
        </div>

        <section id="steps" aria-labelledby="steps-title" className="mt-10 scroll-mt-24">
          <h2 id="steps-title" className={h2}>Step by step</h2>
          <ol className="mt-5 space-y-9">
            {guide.steps.map((s, i) => {
              const size = s.shot && SIZES[s.shot.name];
              return (
                <li key={s.title} id={`step-${i + 1}`} className="grid scroll-mt-24 grid-cols-[2.25rem_minmax(0,1fr)] gap-x-4">
                  <span aria-hidden className="grid size-9 place-items-center rounded-full border border-brand-300 bg-brand-50 text-sm font-bold text-brand-700">{i + 1}</span>
                  <div className="min-w-0">
                    <h3 className="pt-1.5 font-semibold text-slate-900"><GuideText>{s.title}</GuideText></h3>
                    <p className="mt-1.5 max-w-3xl text-[0.9375rem] leading-7 text-slate-700"><GuideText>{s.text}</GuideText></p>
                    {s.shot && size && <ShotFigure src={`/help/${s.shot.name}.webp`} width={size.width} height={size.height} alt={plain(s.shot.alt)} caption={plain(s.shot.caption)} />}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        <section id="tips" aria-labelledby="tips-title" className="mt-12 scroll-mt-24">
          <h2 id="tips-title" className={h2}>Tips</h2>
          <ul className="mt-4 space-y-3 rounded-2xl border border-[var(--pgx-card-border)] bg-[var(--color-surface-2)] p-5 text-sm leading-6 text-slate-700">
            {guide.tips.map((x) => <li key={x} className="flex gap-2.5"><Icon name="sparkle" size={16} className="mt-1 text-brand-700" /><span><GuideText>{x}</GuideText></span></li>)}
          </ul>
        </section>

        <section id="questions" aria-labelledby="questions-title" className="mt-12 scroll-mt-24">
          <h2 id="questions-title" className={h2}>Questions</h2>
          <div className="mt-4 rounded-2xl border border-[var(--pgx-card-border)] bg-surface px-5 shadow-[var(--pgx-card-shadow)]">
            {guide.faq.map((x) => (
              <details key={x.q} className="group border-b border-line py-4 last:border-b-0">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[0.9375rem] font-medium text-slate-800 [&::-webkit-details-marker]:hidden">
                  <span><GuideText>{x.q}</GuideText></span><Icon name="plus" size={17} className="text-brand-700 transition-transform group-open:rotate-45" />
                </summary>
                <p className="mt-2 text-sm leading-6 text-slate-600"><GuideText>{x.a}</GuideText></p>
              </details>
            ))}
          </div>
        </section>

        <section id="related" aria-labelledby="related-title" className="mt-12 scroll-mt-24">
          <h2 id="related-title" className={h2}>Related guides</h2>
          <ul className="mt-4 divide-y divide-[var(--color-line)] rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
            {guide.related.map((r) => {
              const g = guideOf(r)!;
              return (
                <li key={r}>
                  <Link href={`/help/${r}`} className="group flex items-center gap-3 px-5 py-3.5">
                    <Icon name={g.icon} size={17} className="text-brand-700" />
                    <span className="min-w-0 flex-1 text-sm font-semibold text-slate-900 group-hover:text-brand-700">{g.title}</span>
                    <Icon name="arrowRight" size={15} className="text-slate-500 transition-transform group-hover:translate-x-1" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <nav aria-label="Previous and next guide" className="mt-10 grid gap-3 border-t border-line pt-6 text-sm sm:grid-cols-2">
          {previous && <Link href={`/help/${previous.slug}`} rel="prev" className="group"><span className="flex items-center gap-1 text-xs text-slate-500"><Icon name="arrowLeft" size={13} />Previous guide</span><span className="mt-0.5 block font-semibold text-slate-900 group-hover:text-brand-700">{previous.title}</span></Link>}
          {next && <Link href={`/help/${next.slug}`} rel="next" className="group sm:col-start-2 sm:text-right"><span className="flex items-center gap-1 text-xs text-slate-500 sm:justify-end">Next guide<Icon name="arrowRight" size={13} /></span><span className="mt-0.5 block font-semibold text-slate-900 group-hover:text-brand-700">{next.title}</span></Link>}
        </nav>
      </article>
    </div>
  );
}
