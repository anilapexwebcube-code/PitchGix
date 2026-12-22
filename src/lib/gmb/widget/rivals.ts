// The free report's competitor view: for each search, where the business and the competitors the visitor
// picked rank in the same Google Maps search from the business's own address (the audit's rank step).
import type { RankData } from "../types";
import type { WidgetRival } from "./types";

export type RivalRank = {
  keyword: string;
  you: number | null;
  top3: string[];
  rivals: { name: string; position: number | null }[];
};

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();

export function rivalRanks(rank: RankData | null, me: { placeId: string; name: string }, rivals: WidgetRival[]): RivalRank[] {
  if (!rank) return [];
  return rank.keywords.map((k) => {
    const at = (r: { placeId: string; cid?: string; name: string }) => {
      const i = k.results.findIndex((x) => (r.placeId && x.placeId === r.placeId) || (r.cid && x.cid === r.cid) || (!r.placeId && norm(x.name) === norm(r.name)));
      return i < 0 ? null : i + 1;
    };
    return {
      keyword: k.keyword,
      you: k.position ?? at(me),
      top3: k.results.slice(0, 3).map((x) => x.name),
      rivals: rivals.map((r) => ({ name: r.name, position: at(r) })),
    };
  });
}
