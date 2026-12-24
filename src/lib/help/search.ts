import type { IconName } from "@/components/icons";

/** What the search box knows about a guide. Small on purpose: it is sent to the browser. */
export type SearchItem = { slug: string; title: string; summary: string; icon: IconName; category: string; steps: number; words: string };

const wordsOf = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Guides that contain every word typed (the start of a word is enough), best match first. */
export function searchGuides(items: SearchItem[], query: string): SearchItem[] {
  const asked = wordsOf(query);
  if (!asked.length) return [];
  const starts = (text: string, w: string) => wordsOf(text).some((x) => x.startsWith(w));
  return items
    .map((item) => {
      let score = 0;
      for (const w of asked) {
        const s = starts(item.title, w) ? 4 : starts(item.words, w) ? 2 : starts(`${item.summary} ${item.category}`, w) ? 1 : 0;
        if (!s) return { item, score: 0 };
        score += s;
      }
      return { item, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.item);
}
