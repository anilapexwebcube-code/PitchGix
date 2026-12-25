import "server-only";
// Google's confirmed search updates, from its own status page: shaded on the charts, so a drop on those days is not
// blamed on the website. The list below is that page up to 26 December 2026; newer ones are read live, and when the
// page cannot be reached the saved list is still right for the past.
export type GoogleUpdate = { name: string; from: string; /** null: still rolling out */ to: string | null };

const SAVED: GoogleUpdate[] = [
  { name: "June 2025 core update", from: "2025-06-30", to: "2025-07-17" },
  { name: "August 2025 spam update", from: "2025-08-26", to: "2025-09-22" },
  { name: "December 2025 core update", from: "2025-12-11", to: "2025-12-29" },
  { name: "March 2026 spam update", from: "2026-03-24", to: "2026-03-25" },
  { name: "March 2026 core update", from: "2026-03-27", to: "2026-04-08" },
  { name: "May 2026 core update", from: "2026-05-21", to: "2026-06-02" },
  { name: "June 2026 spam update", from: "2026-06-24", to: "2026-06-26" },
  { name: "August 2026 spam update", from: "2026-08-18", to: "2026-08-21" },
  { name: "September 2026 spam update", from: "2026-09-24", to: "2026-10-08" },
  { name: "November 2026 core update", from: "2026-11-10", to: "2026-11-24" },
  { name: "December 2026 core update", from: "2026-11-24", to: "2026-12-18" },
  { name: "December 2026 spam update", from: "2026-12-08", to: "2026-12-09" },
  { name: "January 2027 core update", from: "2026-12-16", to: null },
];
let cache = { at: 0, list: SAVED };

/** Oldest first. Asked twice a day at most. */
export async function googleUpdates(): Promise<GoogleUpdate[]> {
  if (cache.at > Date.now() - 12 * 3_600_000) return cache.list;
  let list = cache.list;
  try {
    const r = await fetch("https://status.search.google.com/incidents.json", { cache: "no-store", signal: AbortSignal.timeout(5_000) });
    const got = r.ok ? ((await r.json()) as { begin?: string; end?: string; external_desc?: string }[]) : [];
    // the page also lists outages and Discover updates: neither moves a position in web search
    const live = got.filter((x) => x.begin && /\bupdate$/i.test(x.external_desc ?? "") && !/discover/i.test(x.external_desc!))
      .map((x) => ({ name: x.external_desc!.slice(0, 80), from: x.begin!.slice(0, 10), to: x.end?.slice(0, 10) ?? null }));
    list = [...new Map([...SAVED, ...live].map((u) => [u.name, u])).values()].sort((a, b) => a.from.localeCompare(b.from));
  } catch { /* the saved list stays */ }
  cache = { at: Date.now(), list };
  return list;
}
