// What the server and the browser both need for the My Links page.
import type { LinkFilters } from "@/lib/link-building/links";
import type { ModuleKind } from "@/lib/link-building/strategy-data";

/** How one link of a type is named and coloured. */
export const KIND: Record<ModuleKind, { label: string; tone: "green" | "violet" | "blue"; dot: string }> = {
  citation: { label: "Citation", tone: "green", dot: "bg-emerald-500" },
  niche: { label: "Niche Blog", tone: "violet", dot: "bg-violet-500" },
  city: { label: "City Blog", tone: "blue", dot: "bg-sky-500" },
};

/** The filters as the end of an address; those on their default are left out. */
export const query = (f: LinkFilters) => {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.campaign) p.set("campaign", f.campaign);
  if (f.creator) p.set("creator", f.creator);
  if (f.type) p.set("type", f.type);
  if (f.status !== "all") p.set("status", f.status);
  if (f.page > 1) p.set("page", String(f.page));
  return p.size ? `?${p}` : "";
};
