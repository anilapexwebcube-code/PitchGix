// One business: the listing, its map score and how it changed, rank by keyword, scans, audits and schedules.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAnyTool } from "@/lib/auth";
import { isAdmin, isUuid } from "@/lib/scope";
import { BUSINESS_TOOLS, TOOLS, type ToolKey } from "@/lib/tools";
import { loadBusiness, type LoadedBusiness } from "@/lib/gmb/businesses";
import { describe } from "@/lib/gmb/grid/schedule";
import { BizPhoto, GradePill } from "@/components/gmb/grid/parts";
import { Delta, Rating, RankSparkline, RankValue, ScoreRing, dayText } from "@/components/gmb/business-parts";
import { CountUp, GlowCard, GlowLink } from "@/components/premium";
import { InlineAction } from "@/components/forms";
import { Badge, Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, Table, Td, Th, buttonClass, fmtDate } from "@/components/ui";
import { Icon } from "@/components/icons";
import { removeBusiness } from "../actions";

export const metadata = { title: "Business" };

/** The listing on Google Maps: its own Maps link, else by Place ID, else none. */
function googleLink(b: LoadedBusiness) {
  if (b.ids.cid) return `https://maps.google.com/?cid=${b.ids.cid}`;
  if (b.ids.placeId) return `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(b.ids.placeId)}`;
  return b.client.mapsUrl || null;
}

function Hero({ b, tools }: { b: LoadedBusiness; tools: readonly ToolKey[] }) {
  const c = b.client, l = b.listing, google = googleLink(b);
  const site = c.website || l?.website || "";
  let host = "";
  try { host = site ? new URL(site).hostname.replace(/^www\./, "") : ""; } catch { host = ""; }
  return (
    <GlowCard className="border border-slate-200 bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-start gap-4">
        <BizPhoto name={c.name} photo={l?.photo} size={64} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {l?.category && <Badge tone="blue">{l.category}</Badge>}
            <Rating rating={l?.rating ?? null} reviews={l?.reviews ?? null} />
          </div>
          <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm text-slate-700 sm:grid-cols-2">
            {(c.address || l?.address) && <div className="flex gap-2"><dt className="sr-only">Address</dt><Icon name="pin" size={16} className="mt-0.5 shrink-0 text-slate-400" /><dd>{c.address || l?.address}</dd></div>}
            {c.phone && <div className="flex gap-2"><dt className="sr-only">Phone</dt><Icon name="phone" size={16} className="mt-0.5 shrink-0 text-slate-400" /><dd><a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="hover:text-brand-700">{c.phone}</a></dd></div>}
            {host && <div className="flex gap-2"><dt className="sr-only">Website</dt><Icon name="external" size={16} className="mt-0.5 shrink-0 text-slate-400" /><dd className="min-w-0 truncate"><a href={site} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">{host}</a></dd></div>}
            {c.keywords.length > 0 && <div className="flex gap-2"><dt className="sr-only">Search terms</dt><Icon name="search" size={16} className="mt-0.5 shrink-0 text-slate-400" /><dd>{c.keywords.join(", ")}</dd></div>}
          </dl>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
        {tools.includes("gmb_grid_scan") && <GlowLink href={b.latestScan ? `/gmb/grid-scan/new?from=${b.latestScan.id}` : "/gmb/grid-scan/new"}><Icon name="target" size={16} /> New map scan</GlowLink>}
        {tools.includes("gmb_audit") && <LinkButton href={`/gmb/audit/${c.id}/start`} variant="secondary"><Icon name="audit" size={16} /> {b.audits.some((a) => a.status === "done") ? "Run a follow-up audit" : "Run an audit"}</LinkButton>}
        {google && <a href={google} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary")}><Icon name="external" size={16} /> View on Google</a>}
        {tools.includes("gmb_audit") && <LinkButton href={`/gmb/audit/${c.id}`} variant="ghost">Edit details</LinkButton>}
      </div>
    </GlowCard>
  );
}

function Visibility({ b }: { b: LoadedBusiness }) {
  const m = b.map;
  const pct = m.measured ? Math.round((m.top3 / m.measured) * 100) : null;
  return (
    <Card title="Visibility score" description="Out of 100 in two halves. The map half is the share of map points where the business is in Google's top 3.">
      <div className="grid gap-5 xl:grid-cols-[auto_1fr]">
        <div className="flex items-center gap-4">
          <ScoreRing score={m.score} size={96} label={m.score != null ? `Map score ${m.score} out of 50` : "No finished map scan yet"} />
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Map half</p>
            <p className="font-mono text-3xl font-semibold tabular-nums text-slate-900">{m.score == null ? "–" : <CountUp to={m.score} duration={1.1} />}<span className="text-lg text-slate-400">/50</span></p>
            <p className="text-xs text-slate-500">{pct != null ? `Top 3 at ${m.top3} of ${m.measured} points (${pct}%)` : "Run a map scan to get it."}</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-line p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Since the first scan</p>
            {m.before != null && m.now != null ? (
              <>
                <p className="mt-1 flex items-baseline gap-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">{m.before} <Icon name="arrowRight" size={16} className="self-center text-slate-400" /> {m.now} <Delta from={m.before} to={m.now} /></p>
                <p className="mt-1 text-xs text-slate-500">Same keywords and grid, from {dayText(m.since)} to the latest scan.</p>
              </>
            ) : <p className="mt-1 text-sm text-slate-600">A change shows after a second scan with the same keyword and grid.</p>}
          </div>
          <div className="rounded-xl border border-dashed border-slate-300 p-4">
            <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">Customer actions half <Badge>Soon</Badge></p>
            <p className="mt-1 text-sm text-slate-600">Calls, direction requests and website clicks per 100 profile views. It comes from Google once the profile can be connected.</p>
          </div>
        </div>
      </div>
    </Card>
  );
}

function Keywords({ b }: { b: LoadedBusiness }) {
  if (!b.trends.length) {
    return (
      <Card title="Map rank by keyword">
        <EmptyState title="No finished map scan yet" description="Scan the business on Google Maps to see where it ranks for each keyword, and how that changes over time." />
      </Card>
    );
  }
  return (
    <Card title="Map rank by keyword" description="The latest scan of each keyword, its trend over every scan, and the change on the same grid." padded={false}>
      <Table>
        <thead><tr><Th>Keyword</Th><Th className="text-right">Average rank</Th><Th className="hidden xl:table-cell">Grade</Th><Th className="text-right">Top 3</Th><Th>Trend</Th><Th className="text-right">Change</Th><Th>Last scan</Th></tr></thead>
        <tbody>
          {b.trends.map((k) => {
            const top3 = k.latest.measured ? Math.round((k.latest.top3 / k.latest.measured) * 100) : null;
            return (
              <tr key={k.keyword} className="hover:bg-surface-2">
                <Td className="font-medium text-slate-900">{k.keyword}</Td>
                <Td className="text-right"><RankValue avg={k.latest.avgRank} /></Td>
                <Td className="hidden xl:table-cell"><GradePill avg={k.latest.avgRank} /></Td>
                <Td className="text-right font-mono tabular-nums">{top3 == null ? "–" : `${top3}%`}</Td>
                <Td><RankSparkline width={96} values={k.history.map((h) => h.avgRank)} label={`Average rank for ${k.keyword} over ${k.history.length} scans`} /></Td>
                <Td className="whitespace-nowrap text-right">{k.first ? <Delta from={k.first.avgRank} to={k.latest.avgRank} rank /> : <span className="text-xs text-slate-400">–</span>}</Td>
                <Td className="whitespace-nowrap"><Link href={`/gmb/grid-scan/${k.latest.scanId}`} className="font-medium text-brand-700 hover:underline">{dayText(k.latest.at)}</Link></Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </Card>
  );
}

function Scans({ b, canScan }: { b: LoadedBusiness; canScan: boolean }) {
  return (
    <Card title="Map scans" description={b.scans.length ? `${b.scans.length} ${b.scans.length === 1 ? "scan" : "scans"} of this business.` : undefined}
      actions={canScan && b.scans.length > 0 ? <Link href={`/gmb/grid-scan?q=${encodeURIComponent(b.client.name)}`} className="text-sm font-medium text-brand-700 hover:underline">All scans</Link> : undefined}>
      {b.scans.length ? (
        <ul className="divide-y divide-line">
          {b.scans.slice(0, 8).map((s) => (
            <li key={s.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <span className="min-w-0 flex-1">
                <Link href={`/gmb/grid-scan/${s.id}`} className="block truncate text-sm font-medium text-slate-900 hover:text-brand-700">{s.keywords.join(", ")}</Link>
                <span className="block truncate text-xs text-slate-500">{s.label} · {dayText(s.at)}</span>
              </span>
              {s.status === "done" ? <Badge tone="green" dot>Finished</Badge> : <Badge tone="amber" dot>Running</Badge>}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-600">No map scan of this business yet.</p>}
    </Card>
  );
}

function Audits({ b, canAudit }: { b: LoadedBusiness; canAudit: boolean }) {
  return (
    <Card title="Profile audits" description={b.audits.length ? `${b.audits.length} ${b.audits.length === 1 ? "audit" : "audits"}.` : undefined}>
      {b.audits.length ? (
        <ul className="divide-y divide-line">
          {b.audits.slice(0, 8).map((a) => (
            <li key={a.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 font-mono text-sm font-semibold tabular-nums text-brand-700">{a.score ?? "–"}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-slate-900">{a.kind === "first" ? "First audit" : "Follow-up"}</span>
                <span className="block text-xs text-slate-500">{dayText(a.at)}{a.shared ? " · shared with the client" : ""}</span>
              </span>
              {a.status === "running" ? <Badge tone="amber" dot>Running</Badge>
                : canAudit ? <Link href={`/gmb/audit/report/${a.id}`} className="text-sm font-medium text-brand-700 hover:underline">Report</Link> : null}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-600">{canAudit ? "No audit yet. Run one to check the profile, website, speed and AI access." : "No audit yet."}</p>}
    </Card>
  );
}

function Schedules({ b }: { b: LoadedBusiness }) {
  if (!b.plans.length) return null;
  return (
    <Card title="Scheduled scans">
      <ul className="divide-y divide-line">
        {b.plans.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 first:pt-0 last:pb-0">
            <span className="min-w-0 flex-1 text-sm"><span className="font-medium text-slate-900">{p.config.keywords.join(", ")}</span><span className="block text-xs text-slate-500">{describe(p.rule)}</span></span>
            {p.active ? <span className="text-xs text-slate-600">Next {fmtDate(p.nextRunAt, p.rule.timezone)}</span> : <Badge tone="amber">Paused</Badge>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

const MORE: ToolKey[] = ["gmb_review_reply", "gmb_review_link", "gmb_suspension_check"];

function Tools({ tools }: { tools: readonly ToolKey[] }) {
  const list = TOOLS.filter((x) => MORE.includes(x.key) && tools.includes(x.key));
  if (!list.length) return null;
  return (
    <Card title="More tools for this business">
      <ul className="grid gap-2">
        {list.map((x) => (
          <li key={x.key}>
            <Link href={x.href} className="pgx-press flex items-center gap-3 rounded-xl border border-line p-3 hover:border-brand-300">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon name={x.icon} size={18} /></span>
              <span className="min-w-0 flex-1 text-sm font-medium text-slate-900">{x.label}</span>
              <Icon name="chevronRight" size={16} className="text-slate-400" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function GoogleConnection() {
  return (
    <Card>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-slate-600"><Icon name="store" size={20} /></span>
        <div>
          <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">Google connection <Badge>Coming soon</Badge></p>
          <p className="mt-1 text-sm text-slate-600">Profile views, calls, website clicks, direction requests, reviews and posts will show here once the Google account that manages this profile can be connected.</p>
        </div>
      </div>
    </Card>
  );
}

async function Body({ params }: { params: Promise<{ clientId: string }> }) {
  const u = await requireAnyTool(BUSINESS_TOOLS);
  const { clientId } = await params;
  if (!isUuid(clientId)) notFound();
  // only the user's own business (an admin: anyone's)
  const b = await loadBusiness(u, clientId);
  if (!b) notFound();
  const canAudit = u.tools.includes("gmb_audit"), canScan = u.tools.includes("gmb_grid_scan");
  const where = [b.listing?.category, b.client.city, isAdmin(u) && b.ownerName ? `Owner: ${b.ownerName}` : null].filter(Boolean).join(" · ");
  return (
    <>
      <PageHeader eyebrow="Business" title={b.client.name} description={where || undefined} back={{ href: "/gmb/businesses", label: "Businesses" }} />
      <div className="space-y-5">
        <Hero b={b} tools={u.tools} />
        <Visibility b={b} />
        <Keywords b={b} />
        <div className="grid gap-5 lg:grid-cols-2">
          <Scans b={b} canScan={canScan} />
          <Audits b={b} canAudit={canAudit} />
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-5"><Schedules b={b} /><GoogleConnection /></div>
          <Tools tools={u.tools} />
        </div>
        {b.audits.length === 0 && (
          <div className="flex justify-end">
            <InlineAction action={removeBusiness} fields={{ id: b.client.id }} label="Remove from businesses" variant="danger"
              confirm={{ title: `Remove ${b.client.name}?`, message: "It leaves your list of businesses. Its map scans and schedules are kept, and nothing changes on Google.", confirmLabel: "Remove", tone: "danger" }} />
          </div>
        )}
      </div>
    </>
  );
}

export default function Page({ params }: PageProps<"/gmb/businesses/[clientId]">) {
  return <Suspense fallback={<PanelSkeleton rows={10} />}><Body params={params} /></Suspense>;
}
