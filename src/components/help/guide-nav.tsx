// The list of all guides beside a guide: categories that open and close, the current one open.
import Link from "next/link";
import { Icon } from "@/components/icons";
import { cx } from "@/components/ui";
import { CATEGORIES } from "@/lib/help";

function Categories({ slug }: { slug: string }) {
  return CATEGORIES.map((c) => (
    <details key={c.id} open={c.guides.some((g) => g.slug === slug)} className="group/cat">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 [&::-webkit-details-marker]:hidden">
        <Icon name="chevronRight" size={14} className="text-slate-500 transition-transform group-open/cat:rotate-90" />
        <span className="flex-1">{c.title}</span>
        <span className="text-xs font-medium text-slate-500 tabular-nums">{c.guides.length}</span>
      </summary>
      <ul className="mb-2 ml-[0.9375rem] border-l border-line">
        {c.guides.map((g) => (
          <li key={g.slug}>
            <Link href={`/help/${g.slug}`} aria-current={g.slug === slug ? "page" : undefined}
              className={cx("-ml-px block border-l-2 py-1.5 pl-4 pr-2 text-[0.8125rem] leading-5", g.slug === slug ? "border-brand-600 bg-brand-50 font-semibold text-brand-700" : "border-transparent text-slate-600 hover:border-slate-400 hover:text-slate-900")}>
              {g.title}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  ));
}

export function GuideNav({ slug }: { slug: string }) {
  return (
    <>
      <nav aria-label="All guides" className="sticky top-24 hidden max-h-[calc(100dvh-7.5rem)] overflow-y-auto pr-1 lg:block">
        <Link href="/help" className="mb-2 flex items-center gap-2 px-2 text-sm font-semibold text-brand-700 hover:underline"><Icon name="arrowLeft" size={15} />All guides</Link>
        <Categories slug={slug} />
      </nav>
      {/* phone and tablet: closed above the guide */}
      <details className="group rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)] lg:hidden">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
          <Icon name="lists" size={16} />All guides
          <Icon name="chevronRight" size={15} className="ml-auto text-slate-500 transition-transform group-open:rotate-90" />
        </summary>
        <nav aria-label="All guides" className="border-t border-line p-2"><Categories slug={slug} /></nav>
      </details>
    </>
  );
}
