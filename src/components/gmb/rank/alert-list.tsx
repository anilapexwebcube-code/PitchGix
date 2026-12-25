// The alerts, newest first: a table on a wide screen, cards on a phone.
import Link from "next/link";
import { Icon, InlineIcon } from "@/components/icons";
import { Badge, Card, EmptyState, Table, Td, Th, buttonClass, cx } from "@/components/ui";
import type { Owners } from "@/lib/owners";
import { ruleLabel, shown } from "@/lib/gmb/rank/rules";
import type { AlertRow, listAlerts } from "@/lib/gmb/rank/store";
import { MarkRead } from "./live";

const day = (iso: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const short = (url: string) => { try { const u = new URL(url); return u.pathname + u.search; } catch { return url; } };
const FILTERS = [["", "All"], ["unread", "Unread"], ["good", "Better"], ["bad", "Worse"], ["maps", "Map scans"]] as const;
const unit = (a: AlertRow) => (a.rule === "voiceDrop" || a.rule === "top3Rise" ? "%" : "");

function Mark({ a }: { a: AlertRow }) {
  const tone = a.up === true ? "border-emerald-200 bg-emerald-50 text-emerald-700" : a.up === false ? "border-red-200 bg-red-50 text-red-700" : "border-line bg-surface-2 text-slate-600";
  return <span className={cx("grid size-8 shrink-0 place-items-center rounded-lg border", tone)}><Icon name={a.rule === "wrongPage" ? "target" : a.rule === "split" ? "copy" : a.rule === "vanished" && !a.up ? "eyeOff" : a.up ? "sortUp" : "sortDown"} size={15} /><span className="sr-only">{a.up ? "Better" : "Worse"}</span></span>;
}
function FromTo({ a }: { a: AlertRow }) {
  if (a.from == null && a.to == null) return <span className="text-slate-500">–</span>;
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-sm font-semibold tabular-nums text-slate-900"><span className="text-slate-600">{shown(a.from)}{a.from != null && unit(a)}</span><InlineIcon name="arrowRight" className="text-slate-500" /><span className="sr-only">to</span>{shown(a.to)}{a.to != null && unit(a)}</span>;
}
const Where = ({ a }: { a: AlertRow }) => a.scanId ? <Link href={`/gmb/grid-scan/${a.scanId}`} className="text-brand-700 hover:underline">Open the scan</Link> : a.page ? <a href={a.page} target="_blank" rel="noreferrer" title={a.page} className="block truncate text-slate-700 hover:text-brand-700">{short(a.page)}</a> : <span className="text-slate-500">–</span>;

export function AlertList({ data, kind, href, tracker, owners, canMarkAll = true }: {
  data: Awaited<ReturnType<typeof listAlerts>>; kind: string; href: (q: { kind?: string; page?: string }) => string; /** only this website's alerts */ tracker?: string; owners?: Owners | null; canMarkAll?: boolean;
}) {
  const { rows, total, unread, page, pages } = data;
  const about = (a: AlertRow) => !tracker && <span className="block text-xs font-normal text-slate-500">{a.trackerId ? <Link href={`/gmb/rank-alerts/${a.trackerId}`} className="hover:text-brand-700 hover:underline">{a.about}</Link> : a.about}{owners?.all && `, ${owners.nameOf(a.ownerId)}`}</span>;
  const mark = (a: AlertRow) => <MarkRead id={a.id} read={!a.readAt} label={a.readAt ? "Mark unread" : "Mark read"} />;
  return (
    <section aria-label="Alerts" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Show" className="pgx-seg">{FILTERS.filter(([k]) => !tracker || k !== "maps").map(([k, label]) => <Link key={k} scroll={false} href={href({ kind: k || undefined })} aria-current={k === kind ? "true" : undefined}>{label}{k === "unread" && unread > 0 && <span className="tabular-nums opacity-70">{unread}</span>}</Link>)}</nav>
        {unread > 0 && canMarkAll && <MarkRead tracker={tracker} read label="Mark all read" />}
      </div>
      <Card padded={false}>
        {!rows.length ? <EmptyState title={kind ? "Nothing here" : "No alerts yet"} description={kind ? "No alert of this kind in the last year." : "The first ones come once a change has held for two days. Until then, no news means nothing moved."} /> : <>
          <div className="hidden md:block"><Table>
            <thead><tr><Th>Keyword</Th><Th>What happened</Th><Th>From, to</Th><Th>Day</Th><Th>Page</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
            <tbody>{rows.map((a) => (
              <tr key={a.id} className={cx(!a.readAt && "bg-brand-50/50")}>
                <Td className="min-w-40 font-semibold text-slate-900"><span className="flex items-start gap-2">{!a.readAt && <span title="Unread" className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-600"><span className="sr-only">Unread</span></span>}<span className="min-w-0">{a.keyword}{about(a)}</span></span></Td>
                <Td className="min-w-64"><span className="flex items-center gap-3"><Mark a={a} /><span><span className="block font-medium text-slate-900">{a.text}</span>{!a.text.startsWith(ruleLabel(a.rule)) && <span className="block text-xs text-slate-500">{ruleLabel(a.rule)}</span>}</span></span></Td>
                <Td><FromTo a={a} /></Td><Td className="whitespace-nowrap">{day(a.day)}</Td><Td className="max-w-48"><Where a={a} /></Td><Td className="text-right">{mark(a)}</Td>
              </tr>
            ))}</tbody>
          </Table></div>
          <ul className="divide-y divide-line md:hidden">{rows.map((a) => (
            <li key={a.id} className={cx("flex gap-3 p-4", !a.readAt && "bg-brand-50/50")}><Mark a={a} />
              <div className="min-w-0 flex-1 text-sm"><p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">{a.keyword}{!a.readAt && <Badge tone="blue">New</Badge>}</p>{about(a)}<p className="mt-1 text-slate-700">{a.text}</p>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1"><FromTo a={a} /><span className="text-xs text-slate-600">{day(a.day)}</span></p><div className="mt-1 text-sm"><Where a={a} /></div><div className="-ml-3 mt-1">{mark(a)}</div></div>
            </li>
          ))}</ul>
        </>}
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
        <p>{total.toLocaleString("en-US")} {total === 1 ? "alert" : "alerts"} in the last year{kind ? " of this kind" : ""}</p>
        {pages > 1 && <nav aria-label="Pages" className="flex items-center gap-2">{page > 1 && <Link href={href({ kind: kind || undefined, page: page > 2 ? String(page - 1) : undefined })} className={buttonClass("secondary", "sm")}><InlineIcon name="chevronLeft" /> Newer</Link>}<span className="tabular-nums">Page {page} of {pages}</span>{page < pages && <Link href={href({ kind: kind || undefined, page: String(page + 1) })} className={buttonClass("secondary", "sm")}>Older <InlineIcon name="chevronRight" /></Link>}</nav>}
      </div>
    </section>
  );
}
