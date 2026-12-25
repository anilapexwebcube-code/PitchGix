// Gmail-style words in the inbox search: from:ann subject:"price list" has:attachment is:unread label:clients after:2026/01/31 -draft
// Pure: used by the list query, the search form and the tests.
export type Search = {
  words: string[]; not: string[]; from: string[]; to: string[]; subject: string[]; label: string[];
  is: string[]; in: string; attachment: boolean; after: Date | null; before: Date | null; priority: string;
};

const DAY = 86_400_000;
const span = (v: string) => { const m = /^(\d{1,4})([dwmy])$/i.exec(v); return m ? Number(m[1]) * { d: 1, w: 7, m: 30, y: 365 }[m[2].toLowerCase() as "d"] * DAY : 0; };
const day = (v: string) => {
  const m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(v);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 ? d : null;
};

export function parseSearch(q: string, now = Date.now()): Search {
  const s: Search = { words: [], not: [], from: [], to: [], subject: [], label: [], is: [], in: "", attachment: false, after: null, before: null, priority: "" };
  for (const m of q.slice(0, 300).matchAll(/(-?)(?:([a-z_]+):)?(?:"([^"]*)"|\(([^)]*)\)|(\S+))/gi)) {
    const [, minus, rawKey] = m, key = (rawKey ?? "").toLowerCase(), v = (m[3] ?? m[4] ?? m[5] ?? "").trim();
    if (!v) continue;
    const low = v.toLowerCase();
    if (!key) (minus ? s.not : s.words).push(v);
    else if (key === "from" || key === "to" || key === "subject" || key === "label") s[key].push(v);
    else if (key === "is") s.is.push(low);
    else if (key === "in") s.in = low;
    else if (key === "has" && /^attachments?$/.test(low)) s.attachment = true;
    else if (key === "after") s.after = day(v) ?? s.after;
    else if (key === "before") s.before = day(v) ?? s.before;
    else if (key === "newer_than" && span(v)) s.after = new Date(now - span(v));
    else if (key === "older_than" && span(v)) s.before = new Date(now - span(v));
    else if (key === "priority") s.priority = low;
    else (minus ? s.not : s.words).push(`${rawKey}:${v}`); // "https://…", or a word with a colon in it
  }
  return s;
}

const quote = (v: string) => { const t = v.replace(/"/g, "").trim(); return /\s/.test(t) ? `"${t}"` : t; };

/** What the search form's fields mean as search words. */
export function writeSearch(f: { from?: string; to?: string; subject?: string; words?: string; not?: string; within?: string; attachment?: boolean }): string {
  return [
    f.from?.trim() && `from:${quote(f.from)}`, f.to?.trim() && `to:${quote(f.to)}`, f.subject?.trim() && `subject:${quote(f.subject)}`,
    f.words?.trim(), ...(f.not?.trim().split(/\s+/).filter(Boolean).map((w) => `-${w}`) ?? []), f.within && `newer_than:${f.within}`, f.attachment && "has:attachment",
  ].filter(Boolean).join(" ");
}
