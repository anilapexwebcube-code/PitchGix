// Saved replies: the variables an inbox reply can use, and filling them in.
// Used in the browser (reply box, editor preview), so it has no server-only imports.
import { BUILTIN_VARIABLES, render } from "./template";

export const REPLY_VARIABLES: { key: string; label: string; sample: string }[] = [
  ...BUILTIN_VARIABLES,
  { key: "deal_website", label: "Deal website", sample: "example.com" },
  { key: "quoted_price", label: "Their quoted price", sample: "USD 120" },
  { key: "final_price", label: "Agreed price", sample: "USD 100" },
  { key: "client", label: "Client", sample: "Acme Corp" },
  { key: "target_url", label: "Target URL", sample: "https://acme.com/page" },
  { key: "published_url", label: "Published URL", sample: "https://example.com/post" },
];

export const SAMPLE_VALUES: Record<string, string> = Object.fromEntries(REPLY_VARIABLES.map((v) => [v.key, v.sample]));

/** Missing values become a visible [key?] marker, so nobody sends a reply with a hole in it by mistake. */
export const MISSING_RE = /\[([a-z0-9_]+)\?\]/g;

export function fillReply(body: string, values: Record<string, string>, seed = "reply"): { text: string; missing: string[] } {
  return render(body, values, { html: false, seed, missingMark: (k) => `[${k}?]` });
}

export function normShortcut(s: string): string {
  return s.trim().toLowerCase().replace(/^\/+/, "").replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
}

export type PickerReply = { id: string; title: string; category: string; shortcut: string; body: string; mine: boolean; personal: boolean; uses: number };

/** Best matches first: shortcut, then title, then category / body words. */
export function rankReplies(all: PickerReply[], query: string): PickerReply[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...all].sort((a, b) => b.uses - a.uses || a.title.localeCompare(b.title));
  const words = q.split(/\s+/).filter(Boolean);
  const scored = all.map((r) => {
    const title = r.title.toLowerCase(), cat = r.category.toLowerCase(), body = r.body.toLowerCase();
    let s = 0;
    if (r.shortcut === q) s += 100;
    else if (r.shortcut.startsWith(q)) s += 60;
    if (title.startsWith(q)) s += 40;
    for (const w of words) {
      if (title.includes(w)) s += 12;
      else if (cat.includes(w)) s += 8;
      else if (r.shortcut.includes(w)) s += 8;
      else if (body.includes(w)) s += 3;
      else return { r, s: -1 };
    }
    return { r, s: s + Math.min(r.uses, 20) / 10 };
  });
  return scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.r);
}
