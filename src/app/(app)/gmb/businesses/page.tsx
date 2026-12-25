// Businesses: one card per business the user looks after, with its map rank and audit score. An admin starts with
// their own and can look at one user's or everyone's; each card then says who added it.
import { Suspense } from "react";
import Link from "next/link";
import { requireAnyTool } from "@/lib/auth";
import { REMOVED_USER, ownersFor, viewAs } from "@/lib/owners";
import { Initials, UserName } from "@/components/owner";
import { CARDS_MAX, ListBar, emptyFor, readQ } from "@/components/list-bar";
import { PageLinks } from "@/components/page-links";
import { countText } from "@/lib/count";
import { PICK_MAX } from "@/lib/gmb/pick";
import { BUSINESS_TOOLS } from "@/lib/tools";
import { alsoAddedBy, listBusinesses, type BusinessCard, type FoundListing } from "@/lib/gmb/businesses";
import { connectedProfile } from "@/lib/gmb/gbp";
import { chipCounts, inWorkspace, loadWorkspaces } from "@/lib/gmb/birdeye/workspaces";
import { WorkspaceBar, WorkspacePicker } from "@/components/gmb/birdeye/workspaces";
import { plainName } from "@/lib/gmb/business-match";
import { BizPhoto } from "@/components/gmb/grid/parts";
import { Rating, RankValue, ScoreRing, dayText } from "@/components/gmb/business-parts";
import { BrandGradient, CountUp, GlowCard } from "@/components/premium";
import { InlineAction } from "@/components/forms";
import { Badge, Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, buttonClass } from "@/components/ui";
import { Icon } from "@/components/icons";
import { addFromScan } from "./actions";

export const metadata = { title: "Businesses" };
type Search = Promise<Record<string, string | string[] | undefined>>;

function BusinessTile({ b, showOwner, google, alsoBy = [], workspaces, workspace }: { b: BusinessCard; showOwner: boolean; google?: string; alsoBy?: string[]; /** its owner's workspaces */ workspaces: { id: string; name: string }[]; workspace: string }) {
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
        <div><dt className="text-[0.6875rem] font-medium uppercase tracking-wide text-slate-500">Map score</dt><dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">{b.map?.score != null ? <>{b.map.score}<span className="text-slate-400">/50</span></> : "–"}</dd></div>
        <div><dt className="text-[0.6875rem] font-medium uppercase tracking-wide text-slate-500">Avg rank</dt><dd className="mt-0.5 text-sm"><RankValue avg={b.map?.avgRank ?? null} /></dd></div>
        <div><dt className="text-[0.6875rem] font-medium uppercase tracking-wide text-slate-500">Audit</dt><dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">{b.audit?.score ?? "–"}</dd></div>
      </dl>
      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-4 text-xs">
        <Badge tone={b.scans ? "blue" : "gray"}>{b.scans} {b.scans === 1 ? "scan" : "scans"}</Badge>
        <Badge tone={b.audit?.count ? "violet" : "gray"}>{b.audit?.count ?? 0} {b.audit?.count === 1 ? "audit" : "audits"}</Badge>
        {b.schedules > 0 && <Badge tone="green" dot>Scheduled</Badge>}
        {google && <span title={`Connected through ${google}`}><Badge tone="blue" dot>Google connected</Badge></span>}
        {alsoBy.length > 0 && <span title={`The same Google listing is also in the list of ${alsoBy.join(", ")}`}><Badge tone="amber">Also added by {alsoBy.length === 1 ? alsoBy[0] : `${alsoBy.length} users`}</Badge></span>}
        {!showOwner && <span className="ml-auto text-slate-500">{dayText(b.lastActivity)}</span>}
      </div>
      {/* above the link that covers the card */}
      {workspaces.length > 0 && <div className="relative z-10 mt-3 w-fit max-w-full"><WorkspacePicker business={b.id} name={b.name} value={workspace} options={workspaces} /></div>}
      {showOwner && (
        <p className="mt-3 flex items-center gap-2 border-t border-line pt-3 text-xs text-slate-600">
          <Initials name={b.ownerName ?? "?"} /><span className="min-w-0 truncate">Added by <span className="relative z-10"><UserName id={b.ownerName ? b.ownerId : null} name={b.ownerName ?? "a removed user"} className="font-semibold text-slate-800" /></span></span>
          <span className="ml-auto shrink-0 text-slate-500">{dayText(b.lastActivity)}</span>
        </p>
      )}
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
  const sp = await searchParams, q = readQ(sp.q);
  const owners = await ownersFor(u, sp.by), viewer = viewAs(u, owners);
  const ws = await loadWorkspaces(u, owners, sp.ws);
  const { businesses: all, found, capped, more, total } = await listBusinesses(viewer, { q, workspace: ws.picked });
  const canAudit = u.tools.includes("gmb_audit"), canScan = u.tools.includes("gmb_grid_scan");

  const businesses = inWorkspace(all, ws), needle = plainName(q);
  // with more than the limit, the database has searched already
  const matching = needle && !capped ? businesses.filter((b) => plainName(`${b.name} ${b.city} ${b.category}`).includes(needle)) : businesses;
  const page = Math.min(Math.max(1, Math.floor(Number(sp.page)) || 1), Math.max(1, Math.ceil(matching.length / CARDS_MAX)));
  const shown = matching.slice((page - 1) * CARDS_MAX, page * CARDS_MAX);
  const [google, same] = await Promise.all([connectedProfile(shown.map((b) => b.id)), alsoAddedBy(u, shown)]);
  for (const b of shown) if (b.ownerId && b.ownerName) owners?.names.set(b.ownerId, b.ownerName);
  // the same listing by Google's other ID, among the businesses on this page
  const sharedBy = new Map<string, Set<string>>();
  if (owners) for (const b of all) if (b.listing) sharedBy.set(b.listing, (sharedBy.get(b.listing) ?? new Set()).add(b.ownerName ?? REMOVED_USER));
  const alsoBy = (b: BusinessCard) => [...new Set([...(same.get(b.placeId) ?? []).filter((x) => x.owner !== b.ownerId).map((x) => x.name ?? REMOVED_USER), ...(sharedBy.get(b.listing) ?? [])])].filter((n) => n !== (b.ownerName ?? REMOVED_USER));
  const href = (p: number) => `/gmb/businesses?${new URLSearchParams(Object.entries({ q, by: owners?.param ?? "", ws: ws.picked, page: p > 1 ? String(p) : "" }).filter(([, v]) => v))}`;

  const tiles = (list: BusinessCard[]) => (
    <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {list.map((b) => <li key={b.id}><BusinessTile b={b} showOwner={!!owners?.all} google={google.get(b.id)} alsoBy={alsoBy(b)} workspaces={ws.list.filter((w) => w.ownerId === b.ownerId)} workspace={ws.of.get(b.id) ?? ""} /></li>)}
    </ul>
  );
  const withMap = businesses.filter((b) => b.map?.score != null);
  const avgScore = withMap.length ? Math.round(withMap.reduce((a, b) => a + (b.map!.score ?? 0), 0) / withMap.length) : null;

  if (!total && !found.length) {
    return (
      <div className="space-y-4">
      <ListBar owners={owners} path="/gmb/businesses" shown={0} />
      <Card>
        <EmptyState title={owners?.other ? "No businesses here" : "No businesses yet"}
          description="Add a business, or run a map scan: every business you scan shows up here, ready to add. Its scans, map score and audits then sit together on one page."
          action={<span className="flex flex-wrap justify-center gap-2">
            {canAudit && <LinkButton href="/gmb/audit/new"><Icon name="plus" size={16} /> Add a business</LinkButton>}
            {canScan && <LinkButton href="/gmb/grid-scan/new" variant="secondary">Run a map scan</LinkButton>}
          </span>} />
      </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Businesses", capped && !q && !ws.picked ? countText(total) : businesses.length],
          ["With a map scan", withMap.length],
          ["Average map score", avgScore == null ? "–" : <><CountUp to={avgScore} duration={1} /><span className="text-slate-400">/50</span></>],
          ["Scheduled", businesses.filter((b) => b.schedules > 0).length],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-2xl border border-slate-200 bg-surface px-4 py-3">
            <p className="text-[0.6875rem] font-medium uppercase tracking-wide text-slate-500">{label}</p>
            <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-slate-900">{typeof value === "number" ? <CountUp to={value} duration={1} /> : value}</p>
          </div>
        ))}
      </div>

      {total > 0 && (
        <section aria-label="Your businesses" className="space-y-3">
          <ListBar owners={owners} path="/gmb/businesses" params={{ ws: ws.picked }} q={q} shown={all.length} max={PICK_MAX} always placeholder="Name, city or category…" />
          {more && <p className="text-xs text-slate-500">The newest {PICK_MAX} are shown, and the numbers above cover those. Use the search to find an older one.</p>}
          {!owners?.all && <WorkspaceBar path="/gmb/businesses" params={{ q, by: owners?.param }} me={u.id} picked={ws.picked} {...chipCounts(ws, all, capped, total)} />}
          {shown.length ? (
            tiles(shown)
          ) : <Card><EmptyState title={q ? `No business matches “${q}”` : "No business here"} description={q ? "Search by the name, the city or the category." : ws.picked ? "This workspace has no business yet. Pick it on a business's card." : emptyFor(owners, q, "businesses")?.description} /></Card>}
          <PageLinks page={page} per={CARDS_MAX} n={matching.length} shown={shown.length} href={href} />
        </section>
      )}

      {found.length > 0 && <Found list={found} showOwner={!!owners?.all} />}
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
