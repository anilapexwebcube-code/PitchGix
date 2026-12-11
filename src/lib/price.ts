// Finds a price in a reply ("$80", "USD 120", "150 dollars", "₹5,000", "Rs. 4000").
// Only amounts written with a currency count, so "I have 25 sites" is not a price.
// Client-safe (no server imports).

export type Price = { amount: number; currency: string; text: string };

const CUR: [RegExp, string][] = [
  [/^(us\$|\$|usd|dollars?|bucks)$/i, "USD"],
  [/^(€|eur|euros?)$/i, "EUR"],
  [/^(£|gbp|pounds?)$/i, "GBP"],
  [/^(₹|rs\.?|inr|rupees?)$/i, "INR"],
  [/^(aud|a\$)$/i, "AUD"],
  [/^(cad|c\$)$/i, "CAD"],
];
const currencyOf = (s: string) => CUR.find(([r]) => r.test(s.trim()))?.[1] ?? null;

const NUM = String.raw`(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?`;
const BEFORE = new RegExp(String.raw`(US\$|A\$|C\$|\$|€|£|₹|\bRs\.?|\bINR|\bUSD|\bEUR|\bGBP|\bAUD|\bCAD)\s?${NUM}`, "gi");
const AFTER = new RegExp(String.raw`\b${NUM}\s?(\$|€|£|USD\b|EUR\b|GBP\b|INR\b|AUD\b|CAD\b|dollars?\b|euros?\b|pounds?\b|rupees?\b|bucks\b)`, "gi");

/** First price in the text, or null. */
export function findPrice(text: string): Price | null {
  const hits: (Price & { at: number })[] = [];
  for (const m of text.matchAll(BEFORE)) {
    const currency = currencyOf(m[1]);
    const amount = Number(m[2].replace(/,/g, "") + (m[3] ? "." + m[3] : ""));
    if (currency) hits.push({ amount, currency, text: m[0].trim(), at: m.index ?? 0 });
  }
  for (const m of text.matchAll(AFTER)) {
    const currency = currencyOf(m[3]);
    const amount = Number(m[1].replace(/,/g, "") + (m[2] ? "." + m[2] : ""));
    if (currency) hits.push({ amount, currency, text: m[0].trim(), at: m.index ?? 0 });
  }
  const ok = hits.filter((h) => h.amount > 0 && h.amount < 1_000_000).sort((a, b) => a.at - b.at);
  if (!ok.length) return null;
  const { amount, currency, text: t } = ok[0];
  return { amount, currency, text: t };
}

export function formatMoney(amount: number | string | null | undefined, currency = "USD") {
  if (amount === null || amount === undefined || amount === "") return "-";
  const n = typeof amount === "string" ? Number(amount) : amount;
  if (!Number.isFinite(n)) return "-";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
  } catch {
    return `${n} ${currency}`;
  }
}

/** The new part of a reply: drops the quoted earlier email and the "On ... wrote:" line above it. */
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const next2 = (l + " " + (lines[i + 1] || "")).trim();
    if (/^On .{4,200}wrote:\s*$/i.test(l.trim()) || /^On .{4,200}wrote:\s*$/i.test(next2)) break;
    if (/^-{2,}\s*Original Message\s*-{2,}/i.test(l.trim())) break;
    if (/^_{8,}\s*$/.test(l.trim())) break; // Outlook separator
    if (/^From:\s.+/i.test(l.trim()) && /^(Sent|Date):\s/i.test((lines[i + 1] || "").trim())) break;
    if (/^>/.test(l.trim())) continue;
    out.push(l);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** "$450 · €80": deal values (final price, else quoted) added up per currency. */
export function sumByCurrency(ds: { currency: string; quotedPrice: string | null; finalPrice: string | null }[]) {
  const m = new Map<string, number>();
  for (const d of ds) {
    const v = Number(d.finalPrice ?? d.quotedPrice ?? 0);
    if (v) m.set(d.currency, (m.get(d.currency) ?? 0) + v);
  }
  return [...m].map(([c, v]) => formatMoney(v, c)).join(" · ");
}
