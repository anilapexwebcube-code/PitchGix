// Small parts the Help pages share.
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { GlowCard } from "@/components/premium";

/** Guide text: **a label** is shown in bold, as the name of something in the app. */
export function GuideText({ children }: { children: string }) {
  return <>{children.split("**").map((part, i) => (i % 2 ? <strong key={i} className="font-semibold text-slate-900">{part}</strong> : part))}</>;
}

export function GuideCard({ guide, category }: {
  guide: { slug: string; title: string; summary: string; icon: IconName; steps: number }; /** shown in search results, where the heading does not say it */ category?: string;
}) {
  return (
    <GlowCard className="pgx-lift group flex h-full flex-col p-5">
      <p className="flex items-center gap-2 text-xs font-medium text-slate-500">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon name={guide.icon} size={16} /></span>
        {category && <span className="truncate">{category}</span>}
        <span className="ml-auto shrink-0">{guide.steps} steps</span>
      </p>
      <h3 className="mt-3 font-semibold tracking-tight text-slate-900">
        {/* the whole card is the link */}
        <Link href={`/help/${guide.slug}`} className="after:absolute after:inset-0 after:z-[2] after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-brand-500">{guide.title}</Link>
      </h3>
      <p className="mt-1.5 text-sm leading-6 text-slate-600"><GuideText>{guide.summary}</GuideText></p>
      <span className="mt-auto flex items-center gap-1 pt-4 text-sm font-semibold text-brand-700">
        Open the guide<Icon name="arrowRight" size={15} className="transition-transform group-hover:translate-x-1" />
      </span>
    </GlowCard>
  );
}
