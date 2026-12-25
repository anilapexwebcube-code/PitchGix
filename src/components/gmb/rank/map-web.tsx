"use client";
// The same keywords on Google Maps and in web search: where one is strong and the other is not.
import { useState } from "react";
import Link from "next/link";
import { addKeywordsAction } from "@/app/(app)/gmb/rank-alerts/actions";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Badge, Card, buttonClass } from "@/components/ui";
import type { KeywordRow, MapLine } from "@/lib/gmb/rank/store";
import { CsvButton, MoveMark, Position, dayName, words } from "./parts";

/** An average map rank of 21 means: not in the top 20 anywhere. */
export const mapText = (m: MapLine) => (m.avg == null ? "–" : m.avg >= 20.95 ? "Over 20" : m.avg.toFixed(1));
const advice = (web: number | null, m: MapLine): [string, "green" | "amber" | "gray"] => {
  const onWeb = web != null && Math.round(web) <= 10, onMap = m.avg != null && m.avg <= 5;
  return onWeb && onMap ? ["Strong on both", "green"] : onMap ? ["Work on the page", "amber"] : onWeb ? ["Work on the profile", "amber"] : ["Work on both", "gray"];
};

export function MapAndWeb({ id, name, business, rows, only }: { id: string; name: string; business: { id: string; name: string }; rows: KeywordRow[]; /** scanned, but not followed here */ only: MapLine[] }) {
  const [busy, setBusy] = useState(false), both = rows.filter((r) => r.map).sort((a, b) => (a.map!.avg ?? 99) - (b.map!.avg ?? 99)), [all, setAll] = useState(false);
  const add = async () => { setBusy(true); const r = await addKeywordsAction(id, only.map((m) => m.keyword)).catch(() => null); setBusy(false); if (r?.ok) toast.success(r.message ?? "Added."); else toast.error(r?.error ?? "We couldn't reach the server. Try again."); };
  return (
    <Card padded={false} title="Map and website side by side" description={<>Latest map scans of <Link href={`/gmb/businesses/${business.id}`} className="font-semibold text-brand-700 hover:underline">{business.name}</Link> next to the website&apos;s position.</>} actions={both.length > 0 && <CsvButton what="map and website positions" name={`${name} map and website`} rows={() => [["Keyword", "Website position", "Average map rank", "In the map top 3 (% of points)", "Map scan"], ...both.map((r) => [r.keyword, r.position, r.map!.avg, r.map!.top3, r.map!.at.slice(0, 10)])]} />}>
      {both.length > 0 && <div className="relative overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-[var(--pgx-thead)] text-xs text-[var(--pgx-thead-fg)]"><tr>{["Keyword", "Website", "Average on the map", "Top 3 on the map", "Scanned", "What to do"].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2.5 font-semibold first:pl-5 last:pr-5">{h}</th>)}</tr></thead>
        <tbody>{(all ? both : both.slice(0, 10)).map((r) => { const m = r.map!, [text, tone] = advice(r.position, m); return (
          <tr key={r.id} className="border-t border-line text-slate-700"><td className="min-w-44 py-2.5 pl-5 pr-3 font-medium text-slate-900">{r.keyword}</td><td className="px-3 py-2.5"><Position value={r.position} /></td><td className="px-3 py-2.5"><span className="flex items-center gap-2 font-mono font-semibold tabular-nums text-slate-900">{mapText(m)}{m.by != null && m.by !== 0 && <MoveMark move={{ by: m.by, thin: false }} />}</span></td>
            <td className="min-w-36 px-3 py-2.5"><span className="flex items-center gap-2"><span className="h-2 w-20 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full" style={{ width: `${m.top3}%`, background: "var(--pgx-chart)" }} /></span><span className="tabular-nums">{m.top3}%</span></span></td><td className="whitespace-nowrap px-3 py-2.5"><Link href={`/gmb/grid-scan/${m.scanId}`} className="text-brand-700 hover:underline">{dayName(m.at.slice(0, 10), false)}</Link></td><td className="whitespace-nowrap py-2.5 pl-3 pr-5"><Badge tone={tone}>{text}</Badge></td></tr>); })}</tbody></table></div>}
      {both.length > 10 && !all && <div className="border-t border-line px-5 py-2.5"><button type="button" onClick={() => setAll(true)} className={buttonClass("ghost", "sm")}>Show all {both.length}</button></div>}
      {only.length > 0 ? <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3.5 text-sm text-slate-700"><Icon name="pin" size={16} className="text-slate-500" /><p className="min-w-0 flex-1 basis-64">{words(only.length, "scanned keyword")} not followed on the website: {only.slice(0, 5).map((m) => m.keyword).join(", ")}{only.length > 5 && ` and ${only.length - 5} more`}</p><button type="button" disabled={busy} onClick={add} className={buttonClass("secondary", "sm")}><Icon name="plus" size={14} />{busy ? "Adding…" : "Follow them too"}</button></div>
        : !both.length && <p className="flex flex-wrap items-center justify-center gap-3 px-6 py-8 text-center text-sm text-slate-600">No finished map scan of this business yet. <Link href="/gmb/grid-scan/new" className={buttonClass("secondary", "sm")}>Run a map scan</Link></p>}
    </Card>
  );
}
