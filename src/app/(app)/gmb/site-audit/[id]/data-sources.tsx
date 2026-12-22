// Settings tab: link a Google account (Search Console + Analytics), pick its properties, the searches to rank-check,
// and whether paid data is switched on. Server-rendered; the property lists come straight from Google.
import { ActionForm, InlineAction, SubmitButton } from "@/components/forms";
import { Badge, Card, Notice } from "@/components/ui";
import { Icon } from "@/components/icons";
import { isAdmin, type Viewer } from "@/lib/scope";
import { listGaProperties, listGscSites, loadLink } from "@/lib/site-audit/google";
import { marketEnabled } from "@/lib/site-audit/market";
import type { SiteSettings } from "@/lib/site-audit/types";
import { chooseGoogle, saveKeywords, unlinkGoogle } from "../actions";

const select = "w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20";

export async function DataSources({ id, domain, settings, viewer, notice }: { id: string; domain: string; settings: SiteSettings; viewer: Viewer; notice?: { ok: boolean; text: string } }) {
  const g = settings.google;
  const link = g ? await loadLink(g.linkId, isAdmin(viewer) ? null : viewer.id) : null;
  let gsc: string[] = [], ga: { id: string; name: string }[] = [], gscErr = "", gaErr = "";
  if (link) {
    [gsc, ga] = await Promise.all([
      link.scopes.includes("webmasters") ? listGscSites(link, domain).catch((e) => { gscErr = (e as Error).message; return []; }) : Promise.resolve([]),
      link.scopes.includes("analytics") ? listGaProperties(link).catch((e) => { gaErr = (e as Error).message; return []; }) : Promise.resolve([]),
    ]);
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-2">
      <Card title="Google Search Console and Analytics" description="Free Google data: the searches people used, clicks, rank movement, visits and where they came from. Read-only access; nothing is changed in Google.">
        {notice && <div className="mb-4"><Notice tone={notice.ok ? "green" : "red"}>{notice.text}</Notice></div>}
        {!g || !link ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-md text-sm text-slate-500">Sign in with the Google account that can see this site in Search Console or Analytics: yours, or the client&apos;s.</p>
            <a href={`/api/oauth/google/data?project=${id}`} className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"><Icon name="globe" size={15} /> Connect Google</a>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
              <p className="text-sm"><span className="text-slate-500">Connected as</span> <span className="font-medium text-slate-900">{link.email}</span></p>
              <InlineAction action={unlinkGoogle} fields={{ id }} label="Disconnect" variant="danger" confirm={{ title: "Disconnect Google from this audit?", message: "Past reports keep their data. New crawls stop reading Search Console and Analytics.", tone: "danger", confirmLabel: "Disconnect" }} />
            </div>
            {link.lastError && <Notice tone="red">{link.lastError}</Notice>}
            <ActionForm action={chooseGoogle} className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="id" value={id} />
              <label className="text-sm font-medium text-slate-700">Search Console property
                <select name="gsc" defaultValue={g.gscSite || gsc[0] || ""} className={`${select} mt-1`}>
                  <option value="">Don&apos;t read Search Console</option>
                  {gsc.map((s) => <option key={s} value={s}>{s.replace(/^sc-domain:/, "Domain: ")}</option>)}
                </select>
                {gscErr ? <span className="mt-1 block text-xs font-normal text-red-700">{gscErr}</span> : !link.scopes.includes("webmasters") ? <span className="mt-1 block text-xs font-normal text-slate-500">Search Console was not ticked at sign-in.</span> : !gsc.length && <span className="mt-1 block text-xs font-normal text-slate-500">This account has no Search Console property.</span>}
              </label>
              <label className="text-sm font-medium text-slate-700">Analytics (GA4) property
                <select name="ga" defaultValue={g.gaProperty} className={`${select} mt-1`}>
                  <option value="">Don&apos;t read Analytics</option>
                  {ga.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                {gaErr ? <span className="mt-1 block text-xs font-normal text-red-700">{gaErr}</span> : !link.scopes.includes("analytics") ? <span className="mt-1 block text-xs font-normal text-slate-500">Analytics was not ticked at sign-in.</span> : !ga.length && <span className="mt-1 block text-xs font-normal text-slate-500">This account has no GA4 property.</span>}
              </label>
              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">{g.gscSite || g.gaProperty ? <>Reading {[g.gscSite && "Search Console", g.gaProperty && "Analytics"].filter(Boolean).join(" and ")} on every crawl.</> : "Pick at least one, then crawl again."}</p>
                <SubmitButton pendingText="Saving…">Save</SubmitButton>
              </div>
            </ActionForm>
          </div>
        )}
      </Card>
      <Card title="Rankings and backlinks" description="Paid data from DataForSEO: where the site ranks for its searches, who else ranks there, and links from other sites.">
        <div className="mb-4 flex items-center gap-2">
          {marketEnabled() ? <Badge tone="green">Switched on</Badge> : <Badge tone="gray">Not set up</Badge>}
          <span className="text-sm text-slate-500">{marketEnabled() ? "Every crawl reads it." : "An admin adds the DataForSEO login on the server to switch it on."}</span>
        </div>
        <ActionForm action={saveKeywords} className="space-y-3">
          <input type="hidden" name="id" value={id} />
          <label className="block text-sm font-medium text-slate-700">Searches to check (one per line, up to 10)
            <textarea name="keywords" rows={5} defaultValue={(settings.keywords ?? []).join("\n")} placeholder={"digital marketing agency jaipur\nseo company jaipur"} className={`${select} mt-1 font-normal`} />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">Left empty, the top 5 Search Console searches are used.</p>
            <SubmitButton variant="secondary" pendingText="Saving…">Save searches</SubmitButton>
          </div>
        </ActionForm>
      </Card>
    </div>
  );
}
