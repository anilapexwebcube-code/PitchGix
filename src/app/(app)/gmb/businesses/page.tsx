// Businesses: one card per business the user looks after, with its map rank and audit score.
import Form from "next/form";
import { Suspense } from "react";
import Link from "next/link";
import { requireAnyTool } from "@/lib/auth";
import { isAdmin } from "@/lib/scope";
import { BUSINESS_TOOLS } from "@/lib/tools";
import { listBusinesses, type BusinessCard, type FoundListing } from "@/lib/gmb/businesses";
import { connectedProfile } from "@/lib/gmb/gbp";
import { plainName } from "@/lib/gmb/business-match";
import { BizPhoto } from "@/components/gmb/grid/parts";
import { Rating, RankValue, ScoreRing, dayText } from "@/components/gmb/business-parts";
import { BrandGradient, CountUp, GlowCard } from "@/components/premium";
import { InlineAction } from "@/components/forms";
import { Badge, Card, EmptyState, Input, LinkButton, PageHeader, PanelSkeleton, buttonClass } from "@/components/ui";
import { Icon } from "@/components/icons";
import { addFromScan } from "./actions";

export const metadata = { title: "Businesses" };
type Search = Promise<Record<string, string | string[] | undefined>>;

function BusinessTile({ b, showOwner, google }: { b: BusinessCard; showOwner: boolean; google?: string }) {
  const where = [b.category, b.city].filter(Boolean).join(" · ");
  return (
    <GlowCard near={false} className="pgx-lift relative flex h-full flex-col border border-slate-200 bg-surface p-5">
      <div className="flex items-start gap-3">
        <BizPhoto name={b.name} photo={b.photo} size={48} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold text-slate-900">
            {/* the whole card opens the business */}
            <Link href={`/gmb/businesses/${b.id}`} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none after:focus-visible:outline-2 after:focus-visible:outline-brand-500">{b.name}</Link>
          </h2>
          {where && <p className="truncate text-xs text-slate-500">{where}</p>}
          <Rating rating={b.rating} reviews={b.reviews} className="mt-1" />
        </div>
        <ScoreRing score={b.map?.score ?? null} size={56} label={b.map?.score != null ? `Map score ${b.map.score} out of 50` : "No finished map scan yet"} />
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-surface-2 p-3 text-center">
        <div><dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Map score</dt><dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">{b.map?.score != null ? <>{b.map.score}<span className="text-slate-400">/50</span></> : "–"}</dd></div>
        <div><dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Avg rank</dt><dd className="mt-0.5 text-sm"><RankValue avg={b.map?.avgRank ?? null} /></dd></div>
        <div><dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Audit</dt><dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">{b.audit?.score ?? "–"}</dd></div>
      </dl>
      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-4 text-xs">
        <Badge tone={b.scans ? "blue" : "gray"}>{b.scans} {b.scans === 1 ? "scan" : "scans"}</Badge>
        <Badge tone={b.audit?.count ? "violet" : "gray"}>{b.audit?.count ?? 0} {b.audit?.count === 1 ? "audit" : "audits"}</Badge>
        {b.schedules > 0 && <Badge tone="green" dot>Scheduled</Badge>}
        {google && <span title={`Connected through ${google}`}><Badge tone="blue" dot>Google connected</Badge></span>}
        <span className="ml-auto text-slate-500">{showOwner && b.ownerName ? `${b.ownerName} · ` : ""}{dayText(b.lastActivity)}</span>
      </div>
    </GlowCard>
  );
}

function Found({ list, showOwner }: { list: FoundListing[]; showOwner: boolean }) {
  return (
    <Card title="Found in your scans" description="Businesses you scanned on the map that are not on your list yet. Add one to see its scans, score and audits together.">
      <ul className="divide-y divide-line">
        {list.slice(0, 50).map((f) => (
          <li key={f.key} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
            <BizPhoto name={f.biz.name} photo={f.biz.photo} size={36} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-900">{f.biz.name}</p>
              <p className="truncate text-xs text-slate-500">{[f.biz.address, `${f.scans} ${f.scans === 1 ? "scan" : "scans"}`, showOwner ? f.ownerName : null].filter(Boolean).join(" · ")}</p>
            </div>
            <Link href={`/gmb/grid-scan/${f.scanId}`} className={buttonClass("ghost", "sm")}>Latest scan</Link>
            <InlineAction action={addFromScan} fields={{ scanId: f.scanId }} label={<><Icon name="plus" size={14} /> Add</>} pendingText="Adding…" />
          </li>
        ))}
      </ul>
    </Card>
  );
}

async function Body({ searchParams }: { searchParams: Search }) {
  const u = await requireAnyTool(BUSINESS_TOOLS);
  const q = String((await searchParams).q ?? "").trim().slice(0, 100);
  const { businesses, found } = await listBusinesses(u);
  const google = await connectedProfile(businesses.map((b) => b.id));
  const admin = isAdmin(u), canAudit = u.tools.includes("gmb_audit"), canScan = u.tools.includes("gmb_grid_scan");
  const needle = plainName(q);
  const shown = needle ? businesses.filter((b) => plainName(`${b.name} ${b.city} ${b.category}`).includes(needle)) : businesses;
  const withMap = businesses.filter((b) => b.map?.score != null);
  const avgScore = withMap.length ? Math.round(withMap.reduce((a, b) => a + (b.map!.score ?? 0), 0) / withMap.length) : null;

  if (!businesses.length && !found.length) {
    return (
      <Card>
        <EmptyState title="No businesses yet"
          description="Add a business, or run a map scan: every business you scan shows up here, ready to add. Its scans, map score and audits then sit together on one page."
          action={<span className="flex flex-wrap justify-center gap-2">
            {canAudit && <LinkButton href="/gmb/audit/new"><Icon name="plus" size={16} /> Add a business</LinkButton>}
            {canScan && <LinkButton href="/gmb/grid-scan/new" variant="secondary">Run a map scan</LinkButton>}
          </span>} />
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Businesses", businesses.length],
          ["With a map scan", withMap.length],
          ["Average map score", avgScore == null ? "–" : <><CountUp to={avgScore} duration={1} /><span className="text-slate-400">/50</span></>],
          ["Scheduled", businesses.filter((b) => b.schedules > 0).length],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-2xl border border-slate-200 bg-surface px-4 py-3">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
            <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-slate-900">{typeof value === "number" ? <CountUp to={value} duration={1} /> : value}</p>
          </div>
        ))}
      </div>

      {businesses.length > 0 && (
        <section aria-label="Your businesses" className="space-y-3">
          <Form action="/gmb/businesses" role="search" className="flex flex-wrap items-center gap-2">
            <Input name="q" type="search" defaultValue={q} key={q} placeholder="Name, city or category" aria-label="Search businesses" className="w-64 min-w-0" />
            <button className={buttonClass("secondary")}>Search</button>
            {q && <Link href="/gmb/businesses" className="text-sm font-medium text-brand-700 hover:underline">Clear</Link>}
          </Form>
          {shown.length ? (
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {shown.map((b) => <li key={b.id}><BusinessTile b={b} showOwner={admin} google={google.get(b.id)} /></li>)}
            </ul>
          ) : <Card><EmptyState title={`No business matches “${q}”`} description="Search by the name, the city or the category." /></Card>}
        </section>
      )}

      {found.length > 0 && <Found list={found} showOwner={admin} />}
    </div>
  );
}

/** Only the buttons for tools the user has. */
async function Actions() {
  const u = await requireAnyTool(BUSINESS_TOOLS);
  return (
    <>
      {u.tools.includes("gmb_grid_scan") && <LinkButton href="/gmb/grid-scan/new" variant="secondary">New map scan</LinkButton>}
      {u.tools.includes("gmb_audit") && <LinkButton href="/gmb/audit/new"><Icon name="plus" size={16} /> Add a business</LinkButton>}
    </>
  );
}

export default function Page({ searchParams }: PageProps<"/gmb/businesses">) {
  return (
    <>
      <PageHeader eyebrow="GMB Tools" title={<BrandGradient>Businesses</BrandGradient>}
        description="Every business you look after, with its Google Maps rank and audit score. Open one to see everything about it in one place."
        actions={<Suspense fallback={null}><Actions /></Suspense>} />
      <Suspense fallback={<PanelSkeleton rows={6} />}><Body searchParams={searchParams} /></Suspense>
    </>
  );
}
