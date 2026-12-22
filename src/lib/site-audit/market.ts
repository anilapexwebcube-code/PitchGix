import "server-only";
// Paid data for a site audit: backlinks and who ranks for the business's searches, from DataForSEO (pay as you go).
// Off until DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD are set. Field names follow DataForSEO's v3 docs
// (backlinks/summary/live, backlinks/referring_domains/live, serp/google/organic/live/advanced); confirm them with one
// live call before switching this on in production. See docs/site-audit-paid-data.md.
import type { MarketData } from "./types";

const API = "https://api.dataforseo.com/v3";
export const marketEnabled = () => !!(process.env.DATAFORSEO_LOGIN && process.env.DATAFORSEO_PASSWORD);
/** Where rankings are checked: a DataForSEO location name (a country, or "City,Region,Country" from their list). */
const location = () => process.env.DATAFORSEO_LOCATION || "India";
const language = () => process.env.DATAFORSEO_LANGUAGE || "en";

type Task<R> = { status_code: number; status_message: string; result?: R[] | null };
async function post<R>(path: string, task: Record<string, unknown>): Promise<R | null> {
  const auth = Buffer.from(`${process.env.DATAFORSEO_LOGIN}:${process.env.DATAFORSEO_PASSWORD}`).toString("base64");
  const res = await fetch(`${API}/${path}`, {
    method: "POST", signal: AbortSignal.timeout(30_000),
    headers: { authorization: `Basic ${auth}`, "content-type": "application/json" }, body: JSON.stringify([task]),
  });
  const j = (await res.json().catch(() => ({}))) as { status_code?: number; status_message?: string; tasks?: Task<R>[] };
  // 20000 is DataForSEO's "Ok."
  if (!res.ok || j.status_code !== 20000) throw new Error(`DataForSEO: ${j.status_message || `HTTP ${res.status}`}`);
  const tk = j.tasks?.[0];
  if (!tk || tk.status_code !== 20000) throw new Error(`DataForSEO: ${tk?.status_message || "no result"}`);
  return tk.result?.[0] ?? null;
}

type Summary = { backlinks?: number; referring_domains?: number; rank?: number; broken_backlinks?: number };
type RefDomains = { items?: { domain?: string; rank?: number; backlinks?: number }[] };
type Serp = { items?: { type?: string; rank_group?: number; domain?: string; url?: string; title?: string }[] };

/** Backlink totals, the strongest linking sites, and the top 10 for each search. Each part fails on its own. */
export async function readMarket(domain: string, keywords: string[]): Promise<MarketData> {
  const out: MarketData = { provider: "DataForSEO", at: new Date().toISOString() };
  const [sum, refs] = await Promise.all([
    post<Summary>("backlinks/summary/live", { target: domain, include_subdomains: true, rank_scale: "one_hundred" }),
    post<RefDomains>("backlinks/referring_domains/live", { target: domain, limit: 10, order_by: ["rank,desc"], rank_scale: "one_hundred" }).catch(() => null),
  ]);
  if (sum) out.backlinks = {
    backlinks: sum.backlinks ?? 0, referringDomains: sum.referring_domains ?? 0, rank: sum.rank ?? null, broken: sum.broken_backlinks ?? 0,
    top: (refs?.items ?? []).map((i) => ({ domain: i.domain ?? "", rank: i.rank ?? null, backlinks: i.backlinks ?? 0 })),
  };
  // one live task per call (DataForSEO's rule for live SERP), sent side by side
  out.serp = await Promise.all(keywords.slice(0, 5).map(async (keyword) => {
    const r = await post<Serp>("serp/google/organic/live/advanced", { keyword, location_name: location(), language_code: language(), device: "mobile", depth: 20 }).catch(() => null);
    const organic = (r?.items ?? []).filter((i) => i.type === "organic");
    const own = organic.find((i) => i.domain && (i.domain === domain || i.domain.endsWith(`.${domain}`)));
    return {
      keyword, location: location(), ownRank: own?.rank_group ?? null,
      top: organic.slice(0, 10).map((i) => ({ rank: i.rank_group ?? 0, domain: i.domain ?? "", url: i.url ?? "", title: i.title ?? "" })),
    };
  }));
  return out;
}

/** The sites that show up most often in the top 10 across the searches: the real search competitors. */
export function competitorsOf(m: MarketData, domain: string) {
  const seen = new Map<string, { domain: string; searches: number; best: number }>();
  for (const s of m.serp ?? []) for (const r of s.top) {
    if (!r.domain || r.domain.endsWith(domain)) continue;
    const d = r.domain.replace(/^www\./, "");
    const x = seen.get(d) ?? { domain: d, searches: 0, best: 99 };
    x.searches++; x.best = Math.min(x.best, r.rank);
    seen.set(d, x);
  }
  return [...seen.values()].sort((a, b) => b.searches - a.searches || a.best - b.best).slice(0, 10);
}
