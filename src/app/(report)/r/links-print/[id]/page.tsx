// A campaign's link report as the PDF maker opens it: only with a link signed a few minutes earlier by
// /api/link-campaigns/<id>/reports/<reportId>, after its own access check.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BrandBar, BrandStyle } from "@/components/report-brand";
import { linksPrintValid, reportById, reportView, showLinkDay } from "@/lib/link-building/report-file";
import { preparedBy } from "@/lib/report-brand/rules";
import { campaignBy } from "@/lib/report-brand/store";
import { cx } from "@/components/ui";

export async function generateMetadata({ params, searchParams }: PageProps<"/r/links-print/[id]">) {
  const { id } = await params, sp = await searchParams, usual = { title: "Link building report", robots: { index: false, follow: false } };
  const x = linksPrintValid(id, String(sp.exp ?? ""), String(sp.sig ?? "")) ? await reportById(id) : null;
  if (!x) return usual;
  const by = await campaignBy(x.ownerId);
  return by.agency || by.hide ? { ...usual, title: { absolute: [usual.title, by.agency].filter(Boolean).join(" · ") } } : usual;
}

const tone: Record<string, string> = { Live: "text-emerald-700", Lost: "text-red-700" };

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { id } = await params, sp = await searchParams;
  if (!linksPrintValid(id, String(sp.exp ?? ""), String(sp.sig ?? ""))) notFound();
  const x = await reportById(id);
  if (!x) notFound();
  const v = reportView(x.name, x.rows, x.createdAt), by = await campaignBy(x.ownerId);
  return (
    <>
      <BrandStyle by={by} />
      <BrandBar by={by} />
      <header className="mb-6 border-b border-line pb-5">
        <p className="text-xs text-slate-500">Link building report · {v.date}{preparedBy(by)}</p>
        <h1 className="mt-1 break-words text-2xl font-semibold text-slate-900">{v.title}</h1>
        {v.campaign && <p className="mt-1 text-sm text-slate-600">{v.campaign}</p>}
      </header>
      <div className="grid grid-cols-4 gap-3">
        {([["Links", v.total], ["Live", v.live], ["Planned", v.planned], ["Lost", v.lost]] as const).map(([k, n]) => (
          <div key={k} className="rounded-xl border border-[var(--pgx-card-border)] p-4"><p className="text-xs text-slate-500">{k}</p><p className={cx("mt-1 text-2xl font-semibold tabular-nums", n ? tone[k] ?? "text-slate-900" : "text-slate-900")}>{n.toLocaleString("en-IN")}</p></div>
        ))}
      </div>
      <h2 className="mt-8 text-base font-semibold text-brand-700">By type</h2>
      <ul className="mt-3 space-y-2.5 text-sm">
        {v.types.map((y) => (
          <li key={y.type} className="grid grid-cols-[10rem_1fr_6rem] items-center gap-3"><span className="font-medium text-slate-900">{y.type}</span>
            <span className="h-2 overflow-hidden rounded-full bg-[var(--pgx-track)] [print-color-adjust:exact]"><span className="block h-full rounded-full bg-brand-600" style={{ width: `${(y.live / y.all) * 100}%` }} /></span>
            <span className="text-right tabular-nums text-slate-600">{y.live} of {y.all} live</span></li>
        ))}
      </ul>
      <h2 className="mt-8 text-base font-semibold text-brand-700">The links</h2>
      <table className="mt-3 w-full table-fixed text-left text-xs">
        <thead><tr className="border-b border-[var(--pgx-card-border)] text-slate-500"><th className="w-[16%] py-2 pr-3 font-medium">Type</th><th className="w-[14%] py-2 pr-3 font-medium">Status</th><th className="w-[38%] py-2 pr-3 font-medium">Published page</th><th className="py-2 font-medium">Links to</th></tr></thead>
        <tbody>
          {v.links.map((l, i) => (
            <tr key={i} className="break-inside-avoid border-b border-line align-top">
              <td className="py-2 pr-3 font-medium text-slate-900">{l.type}</td>
              <td className="py-2 pr-3"><span className={cx("font-semibold", tone[l.status] ?? "text-slate-600")}>{l.status}</span><span className="block text-slate-500">{showLinkDay(l.date)}</span></td>
              <td className="break-all py-2 pr-3">{/^https?:\/\//i.test(l.url) ? <a href={l.url} className="text-brand-700">{l.url}</a> : <span className="text-slate-500">Not published yet</span>}</td>
              <td className="break-all py-2 text-slate-600">{l.target}{l.anchor && <span className="block break-words text-slate-900">{l.anchor}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {v.more > 0 && <p className="mt-4 text-xs text-slate-500">The first {v.links.length.toLocaleString("en-IN")} links are written out here. The CSV file has the other {v.more.toLocaleString("en-IN")} too.</p>}
    </>
  );
}

export default function Page({ params, searchParams }: PageProps<"/r/links-print/[id]">) {
  return <main className="mx-auto max-w-[900px] bg-white p-8"><Suspense><Body params={params} searchParams={searchParams} /></Suspense></main>;
}
